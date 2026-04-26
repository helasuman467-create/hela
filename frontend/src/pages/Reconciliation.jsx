import { useEffect, useState } from "react";
import api from "@/lib/api";
import { MagnifyingGlass, FunnelSimple, ArrowsClockwise, CheckCircle, Warning, X } from "@phosphor-icons/react";

const fmtINR = (n) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n || 0);

const STATUS_LABELS = {
  matched: { c: "status-matched", label: "Matched" },
  mismatch: { c: "status-mismatch", label: "Mismatch" },
  missing_in_portal: { c: "status-missing", label: "Missing in Portal" },
  excess_in_portal: { c: "status-excess", label: "Excess in Portal" },
};

function StatusPill({ s }) {
  const m = STATUS_LABELS[s] || { c: "status-missing", label: s };
  return <span className={`text-[10px] px-2 py-0.5 rounded font-semibold uppercase tracking-wider ${m.c}`}>{m.label}</span>;
}

export default function Reconciliation() {
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [selected, setSelected] = useState(null);
  const [running, setRunning] = useState(false);

  const limit = 50;

  const load = async () => {
    const params = { skip, limit };
    if (status) params.status = status;
    if (q) params.q = q;
    const { data } = await api.get("/invoices", { params });
    setItems(data.items); setTotal(data.total);
    if (!selected && data.items[0]) setSelected(data.items[0]);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [status, skip]);

  const onSearch = (e) => { e.preventDefault(); setSkip(0); load(); };

  const runRecon = async () => {
    setRunning(true);
    try { await api.post("/reconciliation/run", {}); await load(); }
    finally { setRunning(false); }
  };

  const resolve = async (action) => {
    if (!selected) return;
    await api.post("/reconciliation/resolve", {
      invoice_id: selected.id, action, comment: filter,
    });
    await load();
  };

  return (
    <div className="flex flex-col h-screen" data-testid="reconciliation-page">
      <div className="border-b border-border bg-card p-5">
        <div className="flex items-end justify-between flex-wrap gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Workspace</div>
            <h1 className="font-heading text-3xl font-bold tracking-tight mt-1">Reconciliation Workspace</h1>
          </div>
          <div className="flex gap-2">
            <select
              data-testid="filter-status"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setSkip(0); }}
              className="text-xs px-3 py-2 border border-border rounded bg-background"
            >
              <option value="">All Statuses</option>
              <option value="matched">Matched</option>
              <option value="missing_in_portal">Missing in Portal</option>
              <option value="excess_in_portal">Excess in Portal</option>
              <option value="mismatch">Mismatch</option>
            </select>
            <button
              data-testid="run-recon-btn"
              onClick={runRecon}
              disabled={running}
              className="inline-flex items-center gap-1.5 bg-primary text-primary-foreground text-xs font-semibold px-3 py-2 rounded"
            >
              <ArrowsClockwise size={14} weight="bold" className={running ? "animate-spin" : ""} />
              Re-run
            </button>
          </div>
        </div>
        <form onSubmit={onSearch} className="mt-4 flex gap-2 items-center">
          <div className="relative flex-1 max-w-md">
            <MagnifyingGlass size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              data-testid="search-input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search invoice no., GSTIN, vendor…"
              className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded bg-background"
            />
          </div>
          <button data-testid="search-btn" className="text-xs px-3 py-2 border border-border rounded hover:bg-accent flex items-center gap-1.5">
            <FunnelSimple size={14} weight="bold" /> Apply
          </button>
          <span className="text-xs text-muted-foreground ml-auto">
            <span className="font-mono font-semibold">{fmtINR(total)}</span> invoices
          </span>
        </form>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 min-h-0">
        {/* Left: invoice list */}
        <div className="lg:col-span-1 border-r border-border overflow-auto" data-testid="invoice-list">
          {items.map((inv) => (
            <button
              key={inv.id}
              data-testid={`invoice-row-${inv.id}`}
              onClick={() => setSelected(inv)}
              className={`block w-full text-left px-4 py-3 border-b border-border hover:bg-accent transition ${
                selected?.id === inv.id ? "bg-accent" : ""
              }`}
            >
              <div className="flex justify-between items-center mb-1">
                <span className="font-mono text-xs font-semibold">{inv.invoice_no}</span>
                <StatusPill s={inv.match_status} />
              </div>
              <div className="text-xs text-muted-foreground truncate">{inv.vendor_name}</div>
              <div className="flex justify-between items-center mt-1">
                <span className="text-[10px] text-muted-foreground">{inv.invoice_date}</span>
                <span className="font-mono text-xs font-semibold">₹{fmtINR(inv.register?.total || inv.portal?.total)}</span>
              </div>
            </button>
          ))}
          {items.length === 0 && <div className="p-8 text-xs text-muted-foreground text-center">No invoices.</div>}
          <div className="flex justify-between p-3 border-t border-border sticky bottom-0 bg-card">
            <button onClick={() => setSkip(Math.max(0, skip - limit))} disabled={skip === 0}
              className="text-xs px-2 py-1 border border-border rounded disabled:opacity-50">Prev</button>
            <span className="text-[10px] text-muted-foreground">
              {skip + 1}–{Math.min(skip + limit, total)} / {fmtINR(total)}
            </span>
            <button onClick={() => setSkip(skip + limit)} disabled={skip + limit >= total}
              className="text-xs px-2 py-1 border border-border rounded disabled:opacity-50">Next</button>
          </div>
        </div>

        {/* Right: detail */}
        <div className="lg:col-span-2 overflow-auto" data-testid="invoice-detail">
          {!selected ? (
            <div className="p-8 text-sm text-muted-foreground">Select an invoice to view details.</div>
          ) : (
            <div className="p-6">
              <div className="flex items-start justify-between mb-6">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Invoice</div>
                  <h2 className="font-heading text-2xl font-bold mt-1">{selected.invoice_no}</h2>
                  <div className="text-xs text-muted-foreground mt-1">
                    {selected.vendor_name} • {selected.vendor_gstin} • {selected.invoice_date}
                  </div>
                </div>
                <StatusPill s={selected.match_status} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <Pane title="Purchase Register" data={selected.register} present={selected.register?.present} accent="border-foreground" />
                <Pane title="GSTR-2B (Portal)" data={selected.portal} present={selected.portal?.present} accent="border-foreground" />
              </div>

              <div className="border border-border bg-muted/30 p-4 mb-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <Field label="HSN/SAC" value={selected.hsn} mono />
                  <Field label="Tax Rate" value={`${selected.tax_rate}%`} mono />
                  <Field label="Doc Type" value={selected.doc_type} />
                  <Field label="RCM" value={selected.is_rcm ? "Yes" : "No"} />
                </div>
              </div>

              <div className="border border-border p-4">
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2">Resolution</div>
                <input
                  data-testid="resolution-comment"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Add comment / variance reason…"
                  className="w-full px-3 py-2 border border-border rounded text-sm bg-background mb-3"
                />
                <div className="flex gap-2 flex-wrap">
                  <button
                    data-testid="accept-variance-btn"
                    onClick={() => resolve("accept_variance")}
                    className="inline-flex items-center gap-1.5 text-xs px-3 py-2 border border-[hsl(var(--success))] text-[hsl(var(--success))] rounded hover:bg-[hsl(var(--success)/0.1)]"
                  >
                    <CheckCircle size={14} weight="bold" /> Accept Variance
                  </button>
                  <button
                    data-testid="dispute-btn"
                    onClick={() => resolve("dispute")}
                    className="inline-flex items-center gap-1.5 text-xs px-3 py-2 border border-[hsl(var(--warning))] text-[hsl(var(--warning))] rounded hover:bg-[hsl(var(--warning)/0.1)]"
                  >
                    <Warning size={14} weight="bold" /> Dispute
                  </button>
                  <button
                    data-testid="write-off-btn"
                    onClick={() => resolve("write_off")}
                    className="inline-flex items-center gap-1.5 text-xs px-3 py-2 border border-destructive text-destructive rounded hover:bg-destructive/10"
                  >
                    <X size={14} weight="bold" /> Write off ITC
                  </button>
                </div>
                {selected.resolution && (
                  <div className="mt-3 text-xs text-muted-foreground">
                    Last action: <span className="font-semibold">{selected.resolution.action}</span> by {selected.resolution.by}
                    {selected.resolution.comment && <span> — &ldquo;{selected.resolution.comment}&rdquo;</span>}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Pane({ title, data, present, accent }) {
  return (
    <div className={`border-l-2 ${accent} border-y border-r border-border p-4 bg-card`}>
      <div className="flex justify-between items-center mb-3">
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground font-semibold">{title}</div>
        <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${present ? "status-matched" : "status-missing"}`}>
          {present ? "PRESENT" : "ABSENT"}
        </span>
      </div>
      {present ? (
        <div className="grid grid-cols-2 gap-3 text-sm">
          <Field label="Taxable" value={`₹${fmtINR(data.taxable)}`} mono />
          <Field label="Total" value={`₹${fmtINR(data.total)}`} mono bold />
          <Field label="CGST" value={`₹${fmtINR(data.cgst)}`} mono />
          <Field label="SGST" value={`₹${fmtINR(data.sgst)}`} mono />
          <Field label="IGST" value={`₹${fmtINR(data.igst)}`} mono />
        </div>
      ) : (
        <div className="text-xs text-muted-foreground py-4">No record in this source.</div>
      )}
    </div>
  );
}

function Field({ label, value, mono, bold }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className={`mt-0.5 ${mono ? "font-mono" : ""} ${bold ? "font-bold" : ""}`}>{value}</div>
    </div>
  );
}
