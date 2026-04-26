"""Reconciliation engine — 4-way matching with tolerance bands."""
from typing import Tuple


DEFAULT_TOLERANCE_AMOUNT = 1.0  # ±₹1 rounding
DEFAULT_TOLERANCE_PCT = 0.01    # 0.01% for tax rate


def classify(register_present: bool, portal_present: bool,
             register_total: float, portal_total: float,
             tol_amount: float = DEFAULT_TOLERANCE_AMOUNT,
             tol_pct: float = DEFAULT_TOLERANCE_PCT) -> Tuple[str, dict]:
    """Returns (status, detail) where status is one of:
    matched, missing_in_portal, excess_in_portal, mismatch.
    """
    if register_present and not portal_present:
        return "missing_in_portal", {"reason": "Supplier has not filed in portal"}
    if portal_present and not register_present:
        return "excess_in_portal", {"reason": "Invoice not recorded in purchase register"}
    if register_present and portal_present:
        diff = abs(register_total - portal_total)
        pct_diff = (diff / register_total * 100.0) if register_total else 0
        if diff <= tol_amount or pct_diff <= tol_pct:
            return "matched", {"diff": round(diff, 2)}
        return "mismatch", {
            "diff": round(diff, 2),
            "register_total": register_total,
            "portal_total": portal_total,
        }
    return "missing_in_portal", {}


async def run_reconciliation(db, tol_amount: float = DEFAULT_TOLERANCE_AMOUNT,
                             tol_pct: float = DEFAULT_TOLERANCE_PCT) -> dict:
    """Recompute match_status for every invoice. Returns summary counts."""
    counts = {"matched": 0, "missing_in_portal": 0, "excess_in_portal": 0, "mismatch": 0}
    cursor = db.invoices.find({}, {"_id": 0, "id": 1, "register": 1, "portal": 1})
    bulk_ops = []
    async for inv in cursor:
        reg = inv.get("register") or {}
        por = inv.get("portal") or {}
        status, _ = classify(
            reg.get("present", False), por.get("present", False),
            reg.get("total", 0) or 0, por.get("total", 0) or 0,
            tol_amount, tol_pct,
        )
        counts[status] = counts.get(status, 0) + 1
        bulk_ops.append({"id": inv["id"], "status": status})

    # Apply updates in bulk via individual updates (motor lacks bulk_write helper here without import)
    from pymongo import UpdateOne
    updates = [UpdateOne({"id": op["id"]}, {"$set": {"match_status": op["status"]}}) for op in bulk_ops]
    if updates:
        # chunk to avoid too-large writes
        chunk = 1000
        for i in range(0, len(updates), chunk):
            await db.invoices.bulk_write(updates[i:i+chunk], ordered=False)

    counts["total"] = sum(counts.values())
    return counts
