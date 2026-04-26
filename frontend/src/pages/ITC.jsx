import { useEffect, useState } from "react";
import api from "@/lib/api";
import { ScalesIcon, ShieldWarning, Prohibit, ChartLine } from "@phosphor-icons/react";
import { ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, RadialBarChart, RadialBar, PolarAngleAxis } from "recharts";

const fmtINR = (n) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n || 0);

export default function ITC() {
  const [data, setData] = useState(null);
  const [dash, setDash] = useState(null);

  useEffect(() => {
    Promise.all([api.get("/itc/summary"), api.get("/dashboard/summary")])
      .then(([a, b]) => { setData(a.data); setDash(b.data); });
  }, []);

  if (!data || !dash) return <div className="p-8 text-sm text-muted-foreground">Loading ITC dashboard…</div>;

  const total = data.eligible + data.at_risk + data.blocked;
  const eligiblePct = total ? Math.round(data.eligible / total * 100) : 0;

  const splitData = [
    { name: "CGST", value: data.split.cgst, fill: "hsl(var(--chart-1))" },
    { name: "SGST", value: data.split.sgst, fill: "hsl(var(--chart-5))" },
    { name: "IGST", value: data.split.igst, fill: "hsl(var(--chart-2))" },
  ];

  const gaugeData = [{ name: "Health", value: eligiblePct, fill: eligiblePct > 75 ? "hsl(var(--success))" : eligiblePct > 50 ? "hsl(var(--warning))" : "hsl(var(--destructive))" }];

  return (
    <div className="p-8 space-y-8" data-testid="itc-page">
      <div>
        <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Input Tax Credit</div>
        <h1 className="font-heading text-4xl font-black tracking-tight mt-1">ITC Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Eligibility, exposure, and IGST/CGST/SGST split.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card label="ITC Eligible" value={data.eligible} accent="text-[hsl(var(--success))]" icon={ScalesIcon} testid="itc-eligible" sub="Matched & filed" />
        <Card label="ITC at Risk" value={data.at_risk} accent="text-[hsl(var(--warning))]" icon={ShieldWarning} testid="itc-at-risk" sub="Supplier not filed (Sec 16(2)(aa))" />
        <Card label="ITC Blocked" value={data.blocked} accent="text-destructive" icon={Prohibit} testid="itc-blocked" sub="Excess in portal / Rule 38" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="border border-border bg-card p-5" data-testid="itc-health-gauge">
          <h3 className="font-heading font-bold mb-2">ITC Health</h3>
          <ResponsiveContainer width="100%" height={240}>
            <RadialBarChart innerRadius="70%" outerRadius="100%" data={gaugeData} startAngle={180} endAngle={0}>
              <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
              <RadialBar dataKey="value" cornerRadius={6} background />
            </RadialBarChart>
          </ResponsiveContainer>
          <div className="text-center -mt-20">
            <div className="font-mono text-5xl font-black">{eligiblePct}%</div>
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground mt-1">Eligible / Total</div>
          </div>
        </div>

        <div className="border border-border bg-card p-5 lg:col-span-2" data-testid="itc-split-chart">
          <h3 className="font-heading font-bold mb-4">CGST / SGST / IGST Split (Eligible ITC)</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={splitData} layout="vertical" margin={{ left: 40 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <YAxis type="category" dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <Tooltip formatter={(v) => `₹${fmtINR(v)}`} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: 12 }} />
              <Bar dataKey="value" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="border border-border bg-card p-5" data-testid="itc-status-table">
        <h3 className="font-heading font-bold mb-4">ITC by Status</h3>
        <table className="w-full text-sm">
          <thead className="text-xs uppercase tracking-widest text-muted-foreground">
            <tr className="border-b border-border">
              <th className="text-left py-2 font-semibold">Status</th>
              <th className="text-right py-2 font-semibold">Invoices</th>
              <th className="text-right py-2 font-semibold">Register Tax (₹)</th>
              <th className="text-right py-2 font-semibold">Portal Tax (₹)</th>
              <th className="text-right py-2 font-semibold">Eligible ITC (₹)</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {Object.entries(data.by_status).map(([k, v]) => (
              <tr key={k} className="border-b border-border">
                <td className="py-2 capitalize text-foreground font-sans">{k.replace(/_/g, " ")}</td>
                <td className="text-right">{fmtINR(v.count)}</td>
                <td className="text-right">{fmtINR(v.register_tax)}</td>
                <td className="text-right">{fmtINR(v.portal_tax)}</td>
                <td className="text-right font-semibold">{fmtINR(v.itc_amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Card({ label, value, accent, icon: Icon, testid, sub }) {
  return (
    <div className="border border-border bg-card p-5" data-testid={testid}>
      <div className="flex items-start justify-between">
        <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">{label}</span>
        <Icon size={18} weight="bold" className={accent} />
      </div>
      <div className="font-mono text-3xl font-semibold mt-3">₹{fmtINR(value)}</div>
      <div className="text-xs text-muted-foreground mt-1">{sub}</div>
    </div>
  );
}
