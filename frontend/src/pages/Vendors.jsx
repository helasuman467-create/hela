import { useEffect, useState } from "react";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";

const fmtINR = (n) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n || 0);

function ScoreBar({ score }) {
  const color = score > 80 ? "hsl(var(--success))" : score > 60 ? "hsl(var(--warning))" : "hsl(var(--destructive))";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-muted rounded">
        <div className="h-full rounded" style={{ width: `${score}%`, background: color }} />
      </div>
      <span className="font-mono text-xs font-semibold w-8 text-right">{score}</span>
    </div>
  );
}

export default function Vendors() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");

  const load = async () => {
    const { data } = await api.get("/vendors");
    setItems(data.items);
  };
  useEffect(() => { load(); }, []);

  const filtered = items.filter((v) =>
    (!filter || v.name.toLowerCase().includes(filter.toLowerCase()) || v.gstin.toLowerCase().includes(filter.toLowerCase())) &&
    (!stateFilter || v.state === stateFilter)
  );

  const states = [...new Set(items.map((v) => v.state))];

  const toggleBlacklist = async (id) => {
    await api.post(`/vendors/${id}/blacklist`);
    load();
  };

  const canBlacklist = ["super_admin", "gst_manager"].includes(user?.role);

  return (
    <div className="p-8 space-y-6" data-testid="vendors-page">
      <div>
        <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Suppliers</div>
        <h1 className="font-heading text-4xl font-black tracking-tight mt-1">Vendor Hub</h1>
        <p className="text-sm text-muted-foreground mt-1">{items.length} vendors • compliance scoring & ITC exposure.</p>
      </div>

      <div className="flex gap-3 flex-wrap">
        <input
          data-testid="vendor-search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search vendor / GSTIN…"
          className="flex-1 max-w-sm px-3 py-2 text-sm border border-border rounded bg-background"
        />
        <select
          data-testid="vendor-state-filter"
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="text-sm px-3 py-2 border border-border rounded bg-background"
        >
          <option value="">All states</option>
          {states.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm" data-testid="vendor-table">
          <thead className="text-[10px] uppercase tracking-widest text-muted-foreground bg-muted/40">
            <tr>
              <th className="text-left py-2 px-3">Vendor</th>
              <th className="text-left py-2 px-3">GSTIN</th>
              <th className="text-left py-2 px-3">State</th>
              <th className="text-left py-2 px-3">Category</th>
              <th className="text-left py-2 px-3 w-48">Compliance Score</th>
              <th className="text-right py-2 px-3">Match Rate</th>
              <th className="text-right py-2 px-3">ITC at Risk</th>
              <th className="text-right py-2 px-3">Status</th>
              <th className="text-right py-2 px-3"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((v) => (
              <tr key={v.id} className="border-t border-border hover:bg-accent/40">
                <td className="py-2 px-3 font-semibold">{v.name}</td>
                <td className="py-2 px-3 font-mono text-xs">{v.gstin}</td>
                <td className="py-2 px-3 text-xs">{v.state}</td>
                <td className="py-2 px-3 text-xs">{v.category}</td>
                <td className="py-2 px-3"><ScoreBar score={v.compliance_score} /></td>
                <td className="py-2 px-3 text-right font-mono">{v.match_rate}%</td>
                <td className="py-2 px-3 text-right font-mono">₹{fmtINR(v.itc_at_risk)}</td>
                <td className="py-2 px-3 text-right">
                  <span className={`text-[10px] px-2 py-0.5 rounded font-semibold uppercase ${v.blacklisted ? "status-mismatch" : v.compliance_score > 70 ? "status-matched" : "status-missing"}`}>
                    {v.blacklisted ? "Blacklisted" : v.status}
                  </span>
                </td>
                <td className="py-2 px-3 text-right">
                  {canBlacklist && (
                    <button
                      data-testid={`blacklist-${v.id}`}
                      onClick={() => toggleBlacklist(v.id)}
                      className="text-[10px] px-2 py-1 border border-border rounded hover:bg-accent"
                    >
                      {v.blacklisted ? "Unblock" : "Blacklist"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <div className="p-8 text-center text-xs text-muted-foreground">No vendors match.</div>}
      </div>
    </div>
  );
}
