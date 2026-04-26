"""Backend tests for GST Reconciliation API."""
import os
import io
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://gstn-match.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

CREDS = {
    "super_admin": ("admin@gstrecon.in", "admin123"),
    "gst_manager": ("manager@gstrecon.in", "manager123"),
    "tax_analyst": ("analyst@gstrecon.in", "analyst123"),
    "auditor": ("auditor@gstrecon.in", "auditor123"),
    "vendor_user": ("vendor@gstrecon.in", "vendor123"),
}

_tokens = {}


def _login(role):
    if role in _tokens:
        return _tokens[role]
    email, pwd = CREDS[role]
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pwd}, timeout=30)
    assert r.status_code == 200, f"Login failed for {role}: {r.status_code} {r.text}"
    data = r.json()
    assert "access_token" in data and data["user"]["role"] == role
    _tokens[role] = data["access_token"]
    return data["access_token"]


def _h(role):
    return {"Authorization": f"Bearer {_login(role)}"}


# ── Auth ──────────────────────────────────────────────────────────────
class TestAuth:
    def test_login_all_roles(self):
        for role in CREDS:
            tok = _login(role)
            assert isinstance(tok, str) and len(tok) > 10

    def test_login_invalid(self):
        r = requests.post(f"{API}/auth/login", json={"email": "admin@gstrecon.in", "password": "wrong"})
        assert r.status_code == 401

    def test_me(self):
        r = requests.get(f"{API}/auth/me", headers=_h("super_admin"))
        assert r.status_code == 200
        assert r.json()["email"] == "admin@gstrecon.in"

    def test_logout(self):
        r = requests.post(f"{API}/auth/logout")
        assert r.status_code == 200
        assert r.json().get("ok") is True

    def test_me_unauth(self):
        r = requests.get(f"{API}/auth/me")
        assert r.status_code in (401, 403)


# ── Dashboard ─────────────────────────────────────────────────────────
class TestDashboard:
    def test_summary(self):
        r = requests.get(f"{API}/dashboard/summary", headers=_h("super_admin"))
        assert r.status_code == 200
        d = r.json()
        assert "kpis" in d and "by_status" in d and "monthly_trend" in d and "state_breakup" in d
        assert d["kpis"]["total_invoices"] >= 9000  # ~10000 expected
        assert 0 <= d["kpis"]["match_pct"] <= 100
        assert len(d["state_breakup"]) >= 1


# ── Invoices ──────────────────────────────────────────────────────────
class TestInvoices:
    def test_list(self):
        r = requests.get(f"{API}/invoices?limit=10", headers=_h("super_admin"))
        assert r.status_code == 200
        d = r.json()
        assert "total" in d and "items" in d
        assert d["total"] > 0 and len(d["items"]) <= 10

    def test_filter_status(self):
        r = requests.get(f"{API}/invoices?status=matched&limit=5", headers=_h("super_admin"))
        assert r.status_code == 200
        for i in r.json()["items"]:
            assert i["match_status"] == "matched"

    def test_get_single(self):
        r = requests.get(f"{API}/invoices?limit=1", headers=_h("super_admin"))
        inv_id = r.json()["items"][0]["id"]
        r2 = requests.get(f"{API}/invoices/{inv_id}", headers=_h("super_admin"))
        assert r2.status_code == 200
        assert r2.json()["id"] == inv_id

    def test_get_404(self):
        r = requests.get(f"{API}/invoices/NOPE", headers=_h("super_admin"))
        assert r.status_code == 404


# ── Vendors ───────────────────────────────────────────────────────────
class TestVendors:
    def test_list(self):
        r = requests.get(f"{API}/vendors", headers=_h("super_admin"))
        assert r.status_code == 200
        d = r.json()
        assert d["total"] >= 40
        # sorted by compliance_score desc
        scores = [v["compliance_score"] for v in d["items"]]
        assert scores == sorted(scores, reverse=True)

    def test_blacklist_admin_toggle(self):
        items = requests.get(f"{API}/vendors", headers=_h("super_admin")).json()["items"]
        vid = items[0]["id"]
        before = items[0].get("blacklisted", False)
        r = requests.post(f"{API}/vendors/{vid}/blacklist", headers=_h("super_admin"))
        assert r.status_code == 200
        assert r.json()["blacklisted"] != before
        # Toggle back
        requests.post(f"{API}/vendors/{vid}/blacklist", headers=_h("super_admin"))

    def test_blacklist_rbac_forbidden(self):
        items = requests.get(f"{API}/vendors", headers=_h("super_admin")).json()["items"]
        vid = items[0]["id"]
        for role in ("tax_analyst", "auditor", "vendor_user"):
            r = requests.post(f"{API}/vendors/{vid}/blacklist", headers=_h(role))
            assert r.status_code == 403, f"{role} expected 403 got {r.status_code}"


# ── Reconciliation ────────────────────────────────────────────────────
class TestRecon:
    def test_run_admin(self):
        r = requests.post(f"{API}/reconciliation/run", json={}, headers=_h("super_admin"), timeout=60)
        assert r.status_code == 200
        c = r.json()["counts"]
        for k in ("matched", "missing_in_portal", "excess_in_portal", "mismatch", "total"):
            assert k in c

    def test_run_forbidden_for_auditor(self):
        r = requests.post(f"{API}/reconciliation/run", json={}, headers=_h("auditor"))
        assert r.status_code == 403

    def test_run_forbidden_for_vendor(self):
        r = requests.post(f"{API}/reconciliation/run", json={}, headers=_h("vendor_user"))
        assert r.status_code == 403

    def test_runs_list(self):
        r = requests.get(f"{API}/reconciliation/runs", headers=_h("super_admin"))
        assert r.status_code == 200
        assert "items" in r.json()

    def test_resolve(self):
        invs = requests.get(f"{API}/invoices?status=mismatch&limit=1", headers=_h("super_admin")).json()["items"]
        if not invs:
            pytest.skip("no mismatch invoice available")
        r = requests.post(f"{API}/reconciliation/resolve",
                          json={"invoice_id": invs[0]["id"], "action": "accept_variance", "comment": "TEST"},
                          headers=_h("gst_manager"))
        assert r.status_code == 200
        assert r.json()["ok"] is True


# ── ITC ───────────────────────────────────────────────────────────────
class TestITC:
    def test_summary(self):
        r = requests.get(f"{API}/itc/summary", headers=_h("super_admin"))
        assert r.status_code == 200
        d = r.json()
        for k in ("eligible", "at_risk", "blocked", "by_status", "split"):
            assert k in d
        for s in ("cgst", "sgst", "igst"):
            assert s in d["split"]


# ── Upload ────────────────────────────────────────────────────────────
class TestUpload:
    def test_upload_csv(self):
        csv_data = (
            "invoice_no,invoice_date,vendor_gstin,vendor_name,state,taxable,tax_rate\n"
            "TEST_INV001,2025-01-15,27AAAAA0000A1Z5,TEST Vendor,Maharashtra,1000,18\n"
            "TEST_INV002,2025-01-16,27AAAAA0000A1Z5,TEST Vendor,Maharashtra,2000,18\n"
        )
        files = {"file": ("test.csv", io.BytesIO(csv_data.encode()), "text/csv")}
        r = requests.post(f"{API}/upload/invoices", files=files, headers=_h("super_admin"))
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["total_rows"] == 2
        # Re-upload should skip duplicates
        files2 = {"file": ("test.csv", io.BytesIO(csv_data.encode()), "text/csv")}
        r2 = requests.post(f"{API}/upload/invoices", files=files2, headers=_h("super_admin"))
        assert r2.json()["skipped"] >= 1

    def test_upload_forbidden(self):
        files = {"file": ("test.csv", io.BytesIO(b"a,b\n1,2"), "text/csv")}
        for role in ("tax_analyst", "auditor", "vendor_user"):
            r = requests.post(f"{API}/upload/invoices", files=files, headers=_h(role))
            assert r.status_code == 403


# ── Reports ───────────────────────────────────────────────────────────
class TestReports:
    def test_list(self):
        r = requests.get(f"{API}/reports/list", headers=_h("super_admin"))
        assert r.status_code == 200
        assert len(r.json()["items"]) == 4

    @pytest.mark.parametrize("path", [
        "/reports/reconciliation-summary",
        "/reports/itc-mismatch",
        "/reports/vendor-compliance",
    ])
    def test_csv_reports(self, path):
        r = requests.get(f"{API}{path}", headers=_h("super_admin"))
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("text/csv")
        assert len(r.text) > 0

    def test_audit_trail_csv(self):
        r = requests.get(f"{API}/reports/audit-trail", headers=_h("auditor"))
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("text/csv")

    def test_audit_trail_forbidden(self):
        r = requests.get(f"{API}/reports/audit-trail", headers=_h("vendor_user"))
        assert r.status_code == 403


# ── Settings & Users ──────────────────────────────────────────────────
class TestSettings:
    def test_get_settings(self):
        r = requests.get(f"{API}/settings", headers=_h("super_admin"))
        assert r.status_code == 200

    def test_update_settings_super_admin(self):
        r = requests.put(f"{API}/settings", json={"tolerance_amount": 1.5, "tolerance_pct": 1.0},
                         headers=_h("super_admin"))
        assert r.status_code == 200

    def test_update_settings_forbidden(self):
        r = requests.put(f"{API}/settings", json={"x": 1}, headers=_h("gst_manager"))
        assert r.status_code == 403

    def test_users_list(self):
        r = requests.get(f"{API}/users", headers=_h("super_admin"))
        assert r.status_code == 200
        assert len(r.json()["items"]) == 5

    def test_users_forbidden(self):
        r = requests.get(f"{API}/users", headers=_h("auditor"))
        assert r.status_code == 403


# ── GSTN sync ─────────────────────────────────────────────────────────
class TestGSTN:
    def test_sync_admin(self):
        r = requests.post(f"{API}/gstn/sync", headers=_h("super_admin"))
        assert r.status_code == 200
        assert r.json()["mode"] == "mock"

    def test_sync_forbidden(self):
        for role in ("tax_analyst", "auditor", "vendor_user"):
            r = requests.post(f"{API}/gstn/sync", headers=_h(role))
            assert r.status_code == 403


# ── Audit ─────────────────────────────────────────────────────────────
class TestAudit:
    def test_audit_admin(self):
        r = requests.get(f"{API}/audit", headers=_h("super_admin"))
        assert r.status_code == 200
        assert "items" in r.json()

    def test_audit_auditor(self):
        r = requests.get(f"{API}/audit", headers=_h("auditor"))
        assert r.status_code == 200

    def test_audit_forbidden(self):
        for role in ("tax_analyst", "vendor_user"):
            r = requests.get(f"{API}/audit", headers=_h(role))
            assert r.status_code == 403, f"{role} expected 403 got {r.status_code}"
