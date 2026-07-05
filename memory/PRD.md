# GST Reconciliation Web App — PRD

## Original Problem Statement
Build a production-ready, enterprise-grade GST Reconciliation Web Application for a large
corporation (TCS-class) with thousands of vendors, hundreds of GSTINs across multiple states,
and millions of invoices/year. Automate end-to-end reconciliation between GSTR-2A/2B, the
internal purchase register, and GSTR-3B; flag ITC risks; produce audit-ready reports.

User-confirmed scope:
- Stack: React + FastAPI + MongoDB
- MVP modules: Dashboard, Data Ingestion, Reconciliation Engine, ITC Dashboard, Reports
- GSTN integration: mocked (real GSP creds deferred)
- AI features: deferred (Emergent LLM key available)
- Auth: JWT + 5-role RBAC (with optional Google OAuth later)

## User Personas
1. Super Admin — full access, settings, user management
2. GST Manager — uploads, runs recon, blacklists vendors, downloads reports
3. Tax Analyst — runs recon, resolves mismatches
4. External Auditor — read-only on reports + audit trail
5. Vendor User — limited self-service view

## What's Been Implemented (Apr 26 2026)
### Backend (FastAPI + MongoDB)
- JWT auth with httpOnly cookies + Bearer fallback, bcrypt hashing, role gates
- Seed: 5 users, 50 vendors (8 states), 10,000 invoices (60/20/10/10 status mix, 3-month window)
- 4-way reconciliation engine with configurable tolerance bands
- Invoice CRUD + filters (status, vendor, month, state, search)
- Vendor compliance scoring (0–100), blacklist toggle, audit log
- ITC summary (eligible/at-risk/blocked + CGST/SGST/IGST split)
- CSV upload (purchase register) with duplicate detection
- Report exports (CSV): reconciliation summary, ITC mismatch, vendor compliance, audit trail
- Settings (tolerance, GSTIN list), user list, mocked GSTN sync, audit log endpoint

### Frontend (React + Tailwind + Recharts + Phosphor + shadcn)
- Swiss / High-Contrast design system (Chivo + Karla + IBM Plex Mono fonts), light/dark toggle
- Auth flow with role-aware sidebar
- 8 pages: Login, Dashboard, Reconciliation Workspace (split-pane), ITC Dashboard,
  Vendor Hub, Upload Center, Reports, Audit, Settings
- Charts: stacked bars, donut, lines, radial gauge
- Backend tested 37/37 pass (backend tests at `/app/backend/tests/backend_test.py`)

## P0 Backlog (next up)
- Brute-force lockout on login (5-fail / 15-min)
- AG-Grid style virtualization for invoice list (currently paged 50/page)
- PDF + Excel exports (CSV implemented)
- Real GSTN API integration once GSP creds provided
- Modularize server.py into routers (auth/invoices/vendors/recon/reports)

## P1 Backlog
- Multi-level approval workflow with comments + SLA timers
- Email notifications via SMTP/Resend
- Vendor self-service portal (file upload by vendors)
- GSTR-3B vs Purchase Register screen
- Inter-company netting & multi-entity consolidation

## P2 Backlog
- AI features: NLP search, anomaly detection, supplier risk ML model
- 2FA / TOTP
- Scheduled reports (daily/weekly auto-email)
- Elasticsearch-style full-text invoice search
- ITC aging report (>2 years)
