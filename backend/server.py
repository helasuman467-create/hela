"""GST Reconciliation backend — main FastAPI app."""
from dotenv import load_dotenv
from pathlib import Path
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import csv
import io
import logging
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import FastAPI, APIRouter, Depends, HTTPException, Response, Query, UploadFile, File
from fastapi.responses import StreamingResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field

from auth import (
    hash_password, verify_password,
    create_access_token, create_refresh_token,
    set_auth_cookies, clear_auth_cookies,
    get_current_user_payload, require_roles,
)
from seed import seed_all
from recon import run_reconciliation, DEFAULT_TOLERANCE_AMOUNT, DEFAULT_TOLERANCE_PCT

logging.basicConfig(level=logging.INFO,
                    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("gst-recon")

# ── Mongo ────────────────────────────────────────────────────────────
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

# ── App ──────────────────────────────────────────────────────────────
app = FastAPI(title="GST Reconciliation API")
api = APIRouter(prefix="/api")


# ── Models ───────────────────────────────────────────────────────────
class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    email: str
    name: str
    role: str


class ReconRequest(BaseModel):
    tolerance_amount: float = DEFAULT_TOLERANCE_AMOUNT
    tolerance_pct: float = DEFAULT_TOLERANCE_PCT


class ResolveAction(BaseModel):
    invoice_id: str
    action: str  # accept_variance | dispute | write_off
    comment: Optional[str] = ""


# ── Auth routes ──────────────────────────────────────────────────────
@api.post("/auth/login")
async def login(payload: LoginIn, response: Response):
    email = payload.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    uid = user.get("id") or user["email"]
    access = create_access_token(uid, email, user["role"])
    refresh = create_refresh_token(uid)
    set_auth_cookies(response, access, refresh)
    return {
        "user": {"email": email, "name": user.get("name", ""), "role": user["role"]},
        "access_token": access,  # also returned for clients that prefer Bearer
    }


@api.get("/auth/me")
async def me(payload: dict = Depends(get_current_user_payload)):
    user = await db.users.find_one({"email": payload["email"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


@api.post("/auth/logout")
async def logout(response: Response):
    clear_auth_cookies(response)
    return {"ok": True}


# ── Dashboard ────────────────────────────────────────────────────────
@api.get("/dashboard/summary")
async def dashboard_summary(_: dict = Depends(get_current_user_payload)):
    pipeline = [
        {"$group": {
            "_id": "$match_status",
            "count": {"$sum": 1},
            "register_total": {"$sum": "$register.total"},
            "portal_total": {"$sum": "$portal.total"},
            "itc_amount": {"$sum": "$itc_amount"},
        }}
    ]
    by_status = {}
    async for r in db.invoices.aggregate(pipeline):
        by_status[r["_id"] or "unknown"] = {
            "count": r["count"],
            "register_total": round(r["register_total"], 2),
            "portal_total": round(r["portal_total"], 2),
            "itc_amount": round(r["itc_amount"], 2),
        }

    total = sum(s["count"] for s in by_status.values())
    matched = by_status.get("matched", {}).get("count", 0)
    match_pct = round(matched / total * 100, 2) if total else 0
    itc_at_risk = round(by_status.get("missing_in_portal", {}).get("portal_total", 0)
                       + by_status.get("mismatch", {}).get("portal_total", 0), 2)
    pending_mismatches = (by_status.get("mismatch", {}).get("count", 0)
                          + by_status.get("missing_in_portal", {}).get("count", 0))
    itc_eligible = round(by_status.get("matched", {}).get("itc_amount", 0), 2)

    # Monthly trend
    monthly_pipe = [
        {"$group": {"_id": {"month": "$month", "status": "$match_status"},
                    "count": {"$sum": 1},
                    "value": {"$sum": "$register.total"}}},
        {"$sort": {"_id.month": 1}},
    ]
    monthly = {}
    async for r in db.invoices.aggregate(monthly_pipe):
        m = r["_id"]["month"] or "n/a"
        monthly.setdefault(m, {"month": m, "matched": 0, "missing_in_portal": 0,
                               "excess_in_portal": 0, "mismatch": 0, "itc": 0})
        monthly[m][r["_id"]["status"]] = r["count"]
        if r["_id"]["status"] == "matched":
            monthly[m]["itc"] = round(r["value"], 2)
    trend = sorted(monthly.values(), key=lambda x: x["month"])

    # State-wise breakup
    state_pipe = [
        {"$group": {"_id": "$vendor_state", "count": {"$sum": 1},
                    "itc": {"$sum": "$itc_amount"}}},
        {"$sort": {"count": -1}},
    ]
    state_data = []
    async for r in db.invoices.aggregate(state_pipe):
        state_data.append({"state": r["_id"], "count": r["count"],
                           "itc": round(r["itc"], 2)})

    return {
        "kpis": {
            "total_invoices": total,
            "match_pct": match_pct,
            "itc_at_risk": itc_at_risk,
            "pending_mismatches": pending_mismatches,
            "itc_eligible": itc_eligible,
        },
        "by_status": by_status,
        "monthly_trend": trend,
        "state_breakup": state_data,
    }


# ── Invoices ─────────────────────────────────────────────────────────
@api.get("/invoices")
async def list_invoices(
    status: Optional[str] = None,
    vendor_id: Optional[str] = None,
    month: Optional[str] = None,
    state: Optional[str] = None,
    q: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
    _: dict = Depends(get_current_user_payload),
):
    query = {}
    if status:
        query["match_status"] = status
    if vendor_id:
        query["vendor_id"] = vendor_id
    if month:
        query["month"] = month
    if state:
        query["vendor_state"] = state
    if q:
        query["$or"] = [
            {"invoice_no": {"$regex": q, "$options": "i"}},
            {"vendor_name": {"$regex": q, "$options": "i"}},
            {"vendor_gstin": {"$regex": q, "$options": "i"}},
        ]
    total = await db.invoices.count_documents(query)
    items = await db.invoices.find(query, {"_id": 0}).skip(skip).limit(min(limit, 200)).to_list(200)
    return {"total": total, "items": items, "skip": skip, "limit": limit}


@api.get("/invoices/{invoice_id}")
async def get_invoice(invoice_id: str, _: dict = Depends(get_current_user_payload)):
    inv = await db.invoices.find_one({"id": invoice_id}, {"_id": 0})
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return inv


# ── Vendors ──────────────────────────────────────────────────────────
@api.get("/vendors")
async def list_vendors(_: dict = Depends(get_current_user_payload)):
    items = await db.vendors.find({}, {"_id": 0}).to_list(200)
    items.sort(key=lambda v: v["compliance_score"], reverse=True)
    return {"items": items, "total": len(items)}


@api.get("/vendors/{vendor_id}")
async def get_vendor(vendor_id: str, _: dict = Depends(get_current_user_payload)):
    v = await db.vendors.find_one({"id": vendor_id}, {"_id": 0})
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")
    invs = await db.invoices.find({"vendor_id": vendor_id}, {"_id": 0}).limit(100).to_list(100)
    return {"vendor": v, "invoices": invs}


@api.post("/vendors/{vendor_id}/blacklist")
async def toggle_blacklist(vendor_id: str, payload: dict = Depends(require_roles("super_admin", "gst_manager"))):
    v = await db.vendors.find_one({"id": vendor_id})
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")
    new_state = not v.get("blacklisted", False)
    await db.vendors.update_one({"id": vendor_id}, {"$set": {"blacklisted": new_state}})
    await db.audit_log.insert_one({
        "ts": datetime.now(timezone.utc).isoformat(),
        "actor": payload["email"], "action": "blacklist_toggle",
        "target": vendor_id, "details": {"new_state": new_state},
    })
    return {"id": vendor_id, "blacklisted": new_state}


# ── Reconciliation ───────────────────────────────────────────────────
@api.post("/reconciliation/run")
async def reconciliation_run(req: ReconRequest = ReconRequest(),
                              payload: dict = Depends(require_roles("super_admin", "gst_manager", "tax_analyst"))):
    counts = await run_reconciliation(db, req.tolerance_amount, req.tolerance_pct)
    run_doc = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "actor": payload["email"],
        "counts": counts,
        "tolerance_amount": req.tolerance_amount,
        "tolerance_pct": req.tolerance_pct,
    }
    await db.recon_runs.insert_one(run_doc)
    await db.audit_log.insert_one({
        "ts": run_doc["ts"], "actor": payload["email"],
        "action": "reconciliation_run", "details": counts,
    })
    return run_doc | {"_id": None}


@api.get("/reconciliation/runs")
async def list_runs(_: dict = Depends(get_current_user_payload)):
    runs = await db.recon_runs.find({}, {"_id": 0}).sort("ts", -1).limit(20).to_list(20)
    return {"items": runs}


@api.post("/reconciliation/resolve")
async def resolve_invoice(action: ResolveAction, payload: dict = Depends(require_roles(
        "super_admin", "gst_manager", "tax_analyst"))):
    inv = await db.invoices.find_one({"id": action.invoice_id})
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    update = {"resolution": {"action": action.action, "comment": action.comment,
                              "by": payload["email"], "ts": datetime.now(timezone.utc).isoformat()}}
    await db.invoices.update_one({"id": action.invoice_id}, {"$set": update})
    await db.audit_log.insert_one({
        "ts": update["resolution"]["ts"], "actor": payload["email"],
        "action": f"resolve_{action.action}", "target": action.invoice_id,
        "details": {"comment": action.comment},
    })
    return {"ok": True, "resolution": update["resolution"]}


# ── ITC ──────────────────────────────────────────────────────────────
@api.get("/itc/summary")
async def itc_summary(_: dict = Depends(get_current_user_payload)):
    pipeline = [
        {"$group": {
            "_id": "$match_status",
            "itc_amount": {"$sum": "$itc_amount"},
            "register_tax": {"$sum": {"$add": ["$register.cgst", "$register.sgst", "$register.igst"]}},
            "portal_tax": {"$sum": {"$add": ["$portal.cgst", "$portal.sgst", "$portal.igst"]}},
            "count": {"$sum": 1},
        }}
    ]
    by_status = {}
    async for r in db.invoices.aggregate(pipeline):
        by_status[r["_id"] or "unknown"] = {
            "count": r["count"],
            "itc_amount": round(r["itc_amount"], 2),
            "register_tax": round(r["register_tax"], 2),
            "portal_tax": round(r["portal_tax"], 2),
        }

    eligible = by_status.get("matched", {}).get("itc_amount", 0)
    at_risk = by_status.get("missing_in_portal", {}).get("register_tax", 0)
    blocked = round(by_status.get("excess_in_portal", {}).get("portal_tax", 0)
                    + by_status.get("mismatch", {}).get("register_tax", 0) * 0.0, 2)
    blocked = by_status.get("excess_in_portal", {}).get("portal_tax", 0)

    # IGST/CGST/SGST split
    split_pipe = [
        {"$match": {"match_status": "matched"}},
        {"$group": {"_id": None,
                    "cgst": {"$sum": "$register.cgst"},
                    "sgst": {"$sum": "$register.sgst"},
                    "igst": {"$sum": "$register.igst"}}}
    ]
    split = {"cgst": 0, "sgst": 0, "igst": 0}
    async for r in db.invoices.aggregate(split_pipe):
        split = {"cgst": round(r["cgst"], 2), "sgst": round(r["sgst"], 2), "igst": round(r["igst"], 2)}

    return {
        "eligible": round(eligible, 2),
        "at_risk": round(at_risk, 2),
        "blocked": round(blocked, 2),
        "by_status": by_status,
        "split": split,
    }


# ── Upload (CSV invoices into purchase register) ─────────────────────
@api.post("/upload/invoices")
async def upload_invoices(file: UploadFile = File(...),
                           payload: dict = Depends(require_roles("super_admin", "gst_manager"))):
    content = await file.read()
    text = content.decode("utf-8", errors="ignore")
    reader = csv.DictReader(io.StringIO(text))
    inserted = 0
    skipped = 0
    rows = list(reader)
    for row in rows:
        try:
            inv_no = (row.get("invoice_no") or row.get("Invoice No") or "").strip()
            gstin = (row.get("vendor_gstin") or row.get("GSTIN") or "").strip()
            inv_date = (row.get("invoice_date") or row.get("Date") or "").strip()
            if not inv_no or not gstin:
                skipped += 1
                continue
            # Duplicate check
            dup = await db.invoices.find_one({"invoice_no": inv_no, "vendor_gstin": gstin,
                                              "invoice_date": inv_date})
            if dup:
                skipped += 1
                continue
            taxable = float(row.get("taxable") or row.get("Taxable") or 0)
            tax_rate = float(row.get("tax_rate") or row.get("Tax Rate") or 18)
            tax = round(taxable * tax_rate / 100, 2)
            doc = {
                "id": f"U{datetime.now().timestamp():.0f}-{inserted}",
                "invoice_no": inv_no, "invoice_date": inv_date,
                "vendor_gstin": gstin, "vendor_name": row.get("vendor_name", "Unknown"),
                "vendor_state": row.get("state", "Maharashtra"),
                "vendor_id": row.get("vendor_id", ""),
                "buyer_gstin": "27AAACT2727Q1ZZ",
                "hsn": row.get("hsn", "9983"),
                "tax_rate": tax_rate, "is_rcm": False, "doc_type": "invoice",
                "register": {"present": True, "taxable": taxable, "cgst": tax/2, "sgst": tax/2,
                             "igst": 0, "total": round(taxable + tax, 2)},
                "portal": {"present": False, "taxable": 0, "cgst": 0, "sgst": 0, "igst": 0,
                           "total": 0, "source": "GSTR-2B", "filed": False},
                "match_status": "missing_in_portal",
                "itc_eligible": False, "itc_amount": 0,
                "month": inv_date[:7], "uploaded_by": payload["email"],
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            await db.invoices.insert_one(doc)
            inserted += 1
        except Exception as e:
            logger.warning(f"Skipped row: {e}")
            skipped += 1
    await db.audit_log.insert_one({
        "ts": datetime.now(timezone.utc).isoformat(), "actor": payload["email"],
        "action": "upload_invoices",
        "details": {"file": file.filename, "inserted": inserted, "skipped": skipped},
    })
    return {"inserted": inserted, "skipped": skipped, "total_rows": len(rows)}


# ── Reports ──────────────────────────────────────────────────────────
def _csv_response(rows: list, headers: list, filename: str) -> StreamingResponse:
    def generate():
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(headers)
        yield buf.getvalue()
        buf.seek(0); buf.truncate(0)
        for r in rows:
            w.writerow([r.get(h, "") for h in headers])
            yield buf.getvalue()
            buf.seek(0); buf.truncate(0)
    return StreamingResponse(generate(), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@api.get("/reports/reconciliation-summary")
async def report_recon_summary(_: dict = Depends(get_current_user_payload)):
    rows = []
    pipe = [{"$group": {"_id": "$match_status", "count": {"$sum": 1},
                         "value": {"$sum": "$register.total"},
                         "tax": {"$sum": "$itc_amount"}}}]
    async for r in db.invoices.aggregate(pipe):
        rows.append({"status": r["_id"], "count": r["count"],
                     "value": round(r["value"], 2), "tax": round(r["tax"], 2)})
    return _csv_response(rows, ["status", "count", "value", "tax"], "reconciliation_summary.csv")


@api.get("/reports/itc-mismatch")
async def report_itc_mismatch(_: dict = Depends(get_current_user_payload)):
    invs = await db.invoices.find({"match_status": {"$in": ["mismatch", "missing_in_portal"]}},
                                   {"_id": 0}).limit(5000).to_list(5000)
    rows = [{
        "invoice_no": i["invoice_no"], "vendor": i["vendor_name"], "gstin": i["vendor_gstin"],
        "date": i["invoice_date"], "register_total": i["register"]["total"],
        "portal_total": i["portal"]["total"], "status": i["match_status"],
    } for i in invs]
    return _csv_response(rows, ["invoice_no", "vendor", "gstin", "date",
                                 "register_total", "portal_total", "status"],
                         "itc_mismatch.csv")


@api.get("/reports/vendor-compliance")
async def report_vendor_compliance(_: dict = Depends(get_current_user_payload)):
    vs = await db.vendors.find({}, {"_id": 0}).to_list(200)
    rows = [{"id": v["id"], "name": v["name"], "gstin": v["gstin"], "state": v["state"],
             "compliance_score": v["compliance_score"], "match_rate": v["match_rate"],
             "itc_at_risk": v["itc_at_risk"]} for v in vs]
    return _csv_response(rows, ["id", "name", "gstin", "state", "compliance_score",
                                 "match_rate", "itc_at_risk"], "vendor_compliance.csv")


@api.get("/reports/audit-trail")
async def report_audit(_: dict = Depends(require_roles("super_admin", "gst_manager", "auditor"))):
    rows = await db.audit_log.find({}, {"_id": 0}).sort("ts", -1).limit(2000).to_list(2000)
    headers = ["ts", "actor", "action", "target", "details"]
    return _csv_response([{**r, "details": str(r.get("details", ""))} for r in rows],
                         headers, "audit_trail.csv")


@api.get("/reports/list")
async def reports_list(_: dict = Depends(get_current_user_payload)):
    return {"items": [
        {"id": "reconciliation-summary", "name": "Reconciliation Summary Report",
         "description": "Matched/unmatched counts and amounts by status."},
        {"id": "itc-mismatch", "name": "ITC Mismatch Report",
         "description": "Invoice-level mismatches and missing-in-portal entries."},
        {"id": "vendor-compliance", "name": "Vendor Compliance Report",
         "description": "Vendors ranked by compliance score with ITC-at-risk values."},
        {"id": "audit-trail", "name": "Audit Trail Report",
         "description": "Who changed what and when (Admin / Auditor only)."},
    ]}


# ── Settings ─────────────────────────────────────────────────────────
@api.get("/settings")
async def get_settings(_: dict = Depends(get_current_user_payload)):
    s = await db.settings.find_one({"_id": "global"}, {"_id": 0})
    return s or {"tolerance_amount": DEFAULT_TOLERANCE_AMOUNT,
                 "tolerance_pct": DEFAULT_TOLERANCE_PCT,
                 "company_gstins": ["27AAACT2727Q1ZZ"]}


@api.put("/settings")
async def update_settings(s: dict, payload: dict = Depends(require_roles("super_admin"))):
    await db.settings.update_one({"_id": "global"}, {"$set": s}, upsert=True)
    await db.audit_log.insert_one({
        "ts": datetime.now(timezone.utc).isoformat(), "actor": payload["email"],
        "action": "settings_update", "details": s,
    })
    return {"ok": True}


@api.get("/users")
async def list_users(_: dict = Depends(require_roles("super_admin"))):
    items = await db.users.find({}, {"_id": 0, "password_hash": 0}).to_list(50)
    return {"items": items}


# ── GSTN sync (mocked) ───────────────────────────────────────────────
@api.post("/gstn/sync")
async def gstn_sync(payload: dict = Depends(require_roles("super_admin", "gst_manager"))):
    # Mocked: pretends to fetch new portal entries and updates filed=True for some
    await db.invoices.update_many(
        {"match_status": "missing_in_portal"},
        [{"$set": {"portal.filed": False}}],  # leave as missing
    )
    await db.audit_log.insert_one({
        "ts": datetime.now(timezone.utc).isoformat(), "actor": payload["email"],
        "action": "gstn_sync", "details": {"mode": "mock"},
    })
    return {"ok": True, "mode": "mock", "message": "Synced mocked GSTR-2B data."}


# ── Audit ────────────────────────────────────────────────────────────
@api.get("/audit")
async def list_audit(_: dict = Depends(require_roles("super_admin", "auditor", "gst_manager"))):
    rows = await db.audit_log.find({}, {"_id": 0}).sort("ts", -1).limit(200).to_list(200)
    return {"items": rows}


# ── Health ───────────────────────────────────────────────────────────
@api.get("/")
async def root():
    return {"service": "GST Reconciliation API", "ok": True}


# ── App init ─────────────────────────────────────────────────────────
app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_startup():
    await db.users.create_index("email", unique=True)
    await db.invoices.create_index("invoice_no")
    await db.invoices.create_index("vendor_id")
    await db.invoices.create_index("match_status")
    await db.invoices.create_index("month")
    await db.vendors.create_index("id", unique=True)
    logger.info("Seeding starter data (users, vendors, invoices)…")
    await seed_all(db)
    logger.info("Seed complete.")


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
