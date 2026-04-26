import { useEffect, useState } from "react";
import api from "@/lib/api";

export default function Audit() {
  const [items, setItems] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/audit").then(({ data }) => setItems(data.items)).catch((e) => setErr(e.response?.data?.detail || e.message));
  }, []);

  return (
    <div className="p-8 space-y-6" data-testid="audit-page">
      <div>
        <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Trail</div>
        <h1 className="font-heading text-4xl font-black tracking-tight mt-1">Audit Log</h1>
        <p className="text-sm text-muted-foreground mt-1">Complete user-attributed action history.</p>
      </div>
      {err && <div className="text-xs text-destructive">{err}</div>}
      <div className="border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-[10px] uppercase tracking-widest text-muted-foreground bg-muted/40">
            <tr>
              <th className="text-left py-2 px-3">Timestamp</th>
              <th className="text-left py-2 px-3">Actor</th>
              <th className="text-left py-2 px-3">Action</th>
              <th className="text-left py-2 px-3">Target</th>
              <th className="text-left py-2 px-3">Details</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r, i) => (
              <tr key={i} className="border-t border-border">
                <td className="py-2 px-3 font-mono text-xs">{r.ts?.slice(0, 19).replace("T", " ")}</td>
                <td className="py-2 px-3 text-xs">{r.actor}</td>
                <td className="py-2 px-3"><span className="text-[10px] uppercase tracking-wider px-2 py-0.5 bg-accent rounded">{r.action}</span></td>
                <td className="py-2 px-3 font-mono text-xs">{r.target || "—"}</td>
                <td className="py-2 px-3 text-xs text-muted-foreground truncate max-w-md">{JSON.stringify(r.details || {})}</td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan="5" className="text-center py-8 text-xs text-muted-foreground">No audit entries.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
