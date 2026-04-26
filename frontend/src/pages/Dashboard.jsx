import { useEffect, useState } from "react";
import api from "@/lib/api";
import { TrendUp, Warning, ShieldWarning, CheckCircle, ArrowsClockwise } from "@phosphor-icons/react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, PieChart, Pie, Cell, LineChart, Line,
} from "recharts";

const fmtINR = (n) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n || 0);

const STATUS_COLORS = {
  matched: "hsl(160 84% 39%)",
  mismatch: "hsl(0 84% 60%)",
  missing_in_portal: "hsl(38 92% 50%)",
  excess_in_portal: "hsl(215 70% 50%)",
};

function Kpi({ label, value, accent, testid, sub, icon: Icon }) {
  return (
    <div className="border border-border bg-card p-5 hover:-translate-y-0.5 transition-transform" data-testid={testid}>
      <div className="flex items-start justify-between">
        <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">{label}</span>
        {Icon && <Icon size={16} weight="bold" className={accent} />}
      </div>
      <div className="font-mono text-3xl font-semibold mt-3">{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState("");

  const load = async () => {
    try {
      const { data } = await api.get("/dashboard/summary");
      setData(data);
    } catch (e) { setErr(e.message); }
  };

  useEffect(() => { load(); }, []);

  const runRecon = async () => {
    setRunning(true);
    try { await api.post("/reconciliation/run", {}); await load(); }
    catch (e) { setErr(e.response?.data?.detail || e.message); }
    finally { setRunning(false); }
  };

  if (!data) return <div className="p-8 text-sm text-muted-foreground">Loading dashboard…</div>;

  const { kpis, by_status, monthly_trend, state_breakup } = data;

  const statusPie = Object.entries(by_status).map(([k, v]) => ({
    name: k.replace(/_/g, " "), value: v.count, key: k,
  }));

  return (
    <div className="p-8 space-y-8" data-testid="dashboard-page">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Overview</div>
          <h1 className="font-heading text-4xl font-black tracking-tight mt-1">Reconciliation Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Live view of GSTR-2B vs Purchase Register match across all GSTINs.
          </p>
        </div>
        <button
          data-testid="run-reconciliation-btn"
          onClick={runRecon}
          disabled={running}
          className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 text-sm font-semibold rounded-md hover:opacity-90 disabled:opacity-50"
        >
          <ArrowsClockwise size={16} weight="bold" className={running ? "animate-spin" : ""} />
          {running ? "Reconciling…" : "Run Reconciliation"}
        </button>
      </div>

      {err && <div className="text-xs text-destructive">{err}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        <Kpi testid="kpi-total-invoices" label="Total Invoices" value={fmtINR(kpis.total_invoices)} icon={TrendUp} accent="text-foreground" />
        <Kpi testid="kpi-match-pct" label="Match Rate" value={`${kpis.match_pct}%`} icon={CheckCircle} accent="text-[hsl(var(--success))]" sub={`${fmtINR(by_status.matched?.count || 0)} matched`} />
        <Kpi testid="kpi-itc-eligible" label="ITC Eligible" value={`₹${fmtINR(kpis.itc_eligible)}`} icon={CheckCircle} accent="text-[hsl(var(--success))]" />
        <Kpi testid="kpi-itc-at-risk" label="ITC at Risk" value={`₹${fmtINR(kpis.itc_at_risk)}`} icon={ShieldWarning} accent="text-[hsl(var(--warning))]" />
        <Kpi testid="kpi-pending-mismatches" label="Pending Mismatches" value={fmtINR(kpis.pending_mismatches)} icon={Warning} accent="text-destructive" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 border border-border bg-card p-5" data-testid="monthly-trend-chart">
          <div className="flex items-baseline justify-between mb-4">
            <h3 className="font-heading font-bold">Monthly Reconciliation Trend</h3>
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground">Last 3 months</span>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={monthly_trend} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="matched" stackId="a" fill={STATUS_COLORS.matched} />
              <Bar dataKey="missing_in_portal" stackId="a" fill={STATUS_COLORS.missing_in_portal} />
              <Bar dataKey="excess_in_portal" stackId="a" fill={STATUS_COLORS.excess_in_portal} />
              <Bar dataKey="mismatch" stackId="a" fill={STATUS_COLORS.mismatch} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="border border-border bg-card p-5" data-testid="status-breakdown-chart">
          <div className="flex items-baseline justify-between mb-4">
            <h3 className="font-heading font-bold">Status Mix</h3>
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground">Invoice count</span>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={statusPie} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
                {statusPie.map((entry) => (
                  <Cell key={entry.key} fill={STATUS_COLORS[entry.key] || "#888"} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="grid grid-cols-2 gap-2 text-xs mt-2">
            {statusPie.map((s) => (
              <div key={s.key} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ background: STATUS_COLORS[s.key] }} />
                <span className="text-muted-foreground capitalize">{s.name}</span>
                <span className="font-mono ml-auto">{fmtINR(s.value)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-border bg-card p-5" data-testid="state-breakup-chart">
          <h3 className="font-heading font-bold mb-4">State-wise Invoice Distribution</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={state_breakup} layout="vertical" margin={{ left: 80 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <YAxis type="category" dataKey="state" stroke="hsl(var(--muted-foreground))" fontSize={11} width={75} />
              <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: 12 }} />
              <Bar dataKey="count" fill="hsl(var(--primary))" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="border border-border bg-card p-5" data-testid="itc-trend-chart">
          <h3 className="font-heading font-bold mb-4">ITC Eligible vs Mismatch Trend</h3>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={monthly_trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="matched" stroke={STATUS_COLORS.matched} strokeWidth={2} />
              <Line type="monotone" dataKey="mismatch" stroke={STATUS_COLORS.mismatch} strokeWidth={2} />
              <Line type="monotone" dataKey="missing_in_portal" stroke={STATUS_COLORS.missing_in_portal} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
