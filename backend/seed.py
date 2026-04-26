"""Seed dummy data — 5 users, 50 vendors, 10000 invoices."""
import os
import random
from datetime import datetime, timezone, timedelta
from auth import hash_password

INDIAN_STATES = [
    ("Maharashtra", "27"), ("Karnataka", "29"), ("Tamil Nadu", "33"),
    ("Delhi", "07"), ("Telangana", "36"), ("Gujarat", "24"),
    ("Uttar Pradesh", "09"), ("West Bengal", "19"),
]

VENDOR_NAMES = [
    "Reliance Industries", "Infosys Tech", "Wipro Ltd", "Tata Steel", "Adani Power",
    "Mahindra Auto", "HCL Technologies", "Larsen Toubro", "ITC Limited", "Hindalco Co",
    "Bharti Airtel", "Bajaj Finserv", "Asian Paints", "Nestle India", "Britannia Foods",
    "Sun Pharma", "Cipla Ltd", "Dr Reddy Labs", "JSW Steel", "Vedanta Ltd",
    "UltraTech Cement", "Hero Motors", "Bosch India", "Siemens India", "ABB India",
    "Dabur India", "Marico Ltd", "Godrej Group", "Pidilite Inds", "Voltas Ltd",
    "Crompton Greaves", "Havells India", "Berger Paints", "Apollo Tyres", "Ashok Leyland",
    "Eicher Motors", "TVS Motor", "Bajaj Auto", "Force Motors", "Atul Ltd",
    "BASF India", "Coromandel Intl", "Colgate Palm", "Hindustan Unilever", "Page Industries",
    "Trent Ltd", "Avenue Supermart", "Titan Company", "Bata India", "Relaxo Footwear",
]

CATEGORIES = ["Goods", "Services", "Capital Goods"]
HSN_CODES = ["8471", "8517", "9983", "9984", "7308", "8708", "3004", "8443", "9988", "8421"]
TAX_RATES = [5, 12, 18, 28]


def gen_gstin(state_code: str, idx: int) -> str:
    pan = f"AAACR{1000 + idx:04d}M"
    return f"{state_code}{pan}1Z{random.choice('0123456789ABCDEF')}"


async def seed_users(db):
    users_def = [
        ("admin@gstrecon.in", "admin123", "Super Admin", "super_admin"),
        ("manager@gstrecon.in", "manager123", "GST Manager", "gst_manager"),
        ("analyst@gstrecon.in", "analyst123", "Tax Analyst", "tax_analyst"),
        ("auditor@gstrecon.in", "auditor123", "External Auditor", "auditor"),
        ("vendor@gstrecon.in", "vendor123", "Vendor User", "vendor_user"),
    ]
    for email, pw, name, role in users_def:
        existing = await db.users.find_one({"email": email})
        if existing is None:
            await db.users.insert_one({
                "id": email,  # use email as stable id
                "email": email,
                "password_hash": hash_password(pw),
                "name": name,
                "role": role,
                "created_at": datetime.now(timezone.utc).isoformat(),
            })
        else:
            # ensure password stays in sync with .env-defined creds
            await db.users.update_one({"email": email}, {"$set": {
                "password_hash": hash_password(pw), "role": role, "name": name
            }})


async def seed_vendors(db):
    if await db.vendors.count_documents({}) >= 50:
        return
    await db.vendors.delete_many({})
    docs = []
    for i, name in enumerate(VENDOR_NAMES):
        state, code = INDIAN_STATES[i % len(INDIAN_STATES)]
        gstin = gen_gstin(code, i)
        compliance = random.randint(40, 98)
        docs.append({
            "id": f"V{i+1:04d}",
            "name": name,
            "gstin": gstin,
            "state": state,
            "state_code": code,
            "category": random.choice(CATEGORIES),
            "compliance_score": compliance,
            "filing_regularity": min(100, compliance + random.randint(-10, 10)),
            "match_rate": min(100, compliance + random.randint(-15, 5)),
            "itc_at_risk": round(random.uniform(0, 500000), 2),
            "status": "active" if compliance > 50 else "watch",
            "blacklisted": False,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    await db.vendors.insert_many(docs)


async def seed_invoices(db):
    """Create 10,000 invoices split between purchase register and portal (GSTR-2A/2B)."""
    if await db.invoices.count_documents({}) >= 10000:
        return
    await db.invoices.delete_many({})
    vendors = await db.vendors.find({}, {"_id": 0}).to_list(100)
    if not vendors:
        return
    now = datetime.now(timezone.utc)
    docs = []
    # Distribution: 60% matched, 20% missing in portal, 10% excess in portal, 10% mismatch
    total = 10000
    matched = int(total * 0.6)
    missing = int(total * 0.2)
    excess = int(total * 0.1)
    mismatch = total - matched - missing - excess

    inv_no = 1
    for status_type, count in [("matched", matched), ("missing_in_portal", missing),
                                ("excess_in_portal", excess), ("mismatch", mismatch)]:
        for _ in range(count):
            v = random.choice(vendors)
            month_back = random.randint(0, 2)  # last 3 months
            day_offset = random.randint(0, 28)
            inv_date = (now - timedelta(days=month_back * 30 + day_offset)).date().isoformat()
            taxable = round(random.uniform(5000, 1000000), 2)
            tax_rate = random.choice(TAX_RATES)
            tax_amount = round(taxable * tax_rate / 100, 2)
            # IGST vs CGST+SGST split (assume buyer in MH for IGST=interstate logic)
            buyer_state = "Maharashtra"
            if v["state"] == buyer_state:
                cgst = round(tax_amount / 2, 2)
                sgst = round(tax_amount / 2, 2)
                igst = 0.0
            else:
                cgst = sgst = 0.0
                igst = tax_amount
            total_value = round(taxable + tax_amount, 2)
            invoice_no = f"INV-{inv_date.replace('-','')[:6]}-{inv_no:06d}"
            inv_no += 1

            in_register = status_type in ("matched", "missing_in_portal", "mismatch")
            in_portal = status_type in ("matched", "excess_in_portal", "mismatch")

            # for mismatch, the portal record will have a small value diff
            register_taxable = taxable
            portal_taxable = taxable
            register_tax = tax_amount
            portal_tax = tax_amount
            if status_type == "mismatch":
                diff_pct = random.choice([0.5, 1, 2, 3])
                portal_taxable = round(taxable * (1 + diff_pct / 100), 2)
                portal_tax = round(portal_taxable * tax_rate / 100, 2)

            docs.append({
                "id": f"I{inv_no:07d}",
                "invoice_no": invoice_no,
                "invoice_date": inv_date,
                "vendor_id": v["id"],
                "vendor_name": v["name"],
                "vendor_gstin": v["gstin"],
                "vendor_state": v["state"],
                "buyer_gstin": "27AAACT2727Q1ZZ",  # company GSTIN (Maharashtra)
                "hsn": random.choice(HSN_CODES),
                "tax_rate": tax_rate,
                "is_rcm": random.random() < 0.05,
                "doc_type": random.choices(["invoice", "credit_note", "debit_note"], weights=[90, 5, 5])[0],
                "register": {
                    "present": in_register,
                    "taxable": register_taxable if in_register else 0,
                    "cgst": round(register_tax/2, 2) if (in_register and igst == 0) else 0,
                    "sgst": round(register_tax/2, 2) if (in_register and igst == 0) else 0,
                    "igst": register_tax if (in_register and igst > 0) else 0,
                    "total": round(register_taxable + register_tax, 2) if in_register else 0,
                },
                "portal": {
                    "present": in_portal,
                    "taxable": portal_taxable if in_portal else 0,
                    "cgst": round(portal_tax/2, 2) if (in_portal and igst == 0) else 0,
                    "sgst": round(portal_tax/2, 2) if (in_portal and igst == 0) else 0,
                    "igst": portal_tax if (in_portal and igst > 0) else 0,
                    "total": round(portal_taxable + portal_tax, 2) if in_portal else 0,
                    "source": "GSTR-2B",
                    "filed": status_type != "missing_in_portal",
                },
                "match_status": status_type,
                "itc_eligible": (status_type == "matched") and (random.random() > 0.05),
                "itc_amount": tax_amount if (status_type == "matched") else 0,
                "month": inv_date[:7],
                "created_at": now.isoformat(),
            })

    # batch insert in chunks
    chunk = 1000
    for i in range(0, len(docs), chunk):
        await db.invoices.insert_many(docs[i:i+chunk])


async def seed_all(db):
    await seed_users(db)
    await seed_vendors(db)
    await seed_invoices(db)
