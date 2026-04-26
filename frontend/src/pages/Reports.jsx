import { useEffect, useState } from "react";
import api, { API_BASE } from "@/lib/api";
import { DownloadSimple, FileText } from "@phosphor-icons/react";

export default function Reports() {
  const [items, setItems] = useState([]);

  useEffect(() => { api.get("/reports/list").then(({ data }) => setItems(data.items)); }, []);

  const download = async (id) => {
    const tok = localStorage.getItem("gst_token");
    const url = `${API_BASE}/reports/${id}`;
    // Use fetch with credentials AND bearer for cross-origin reliability
    const res = await fetch(url, {
      credentials: "include",
      headers: tok ? { Authorization: `Bearer ${tok}` } : {},
    });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `${id}.csv`; a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="p-8 space-y-6" data-testid="reports-page">
      <div>
        <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Output</div>
        <h1 className="font-heading text-4xl font-black tracking-tight mt-1">Reports Center</h1>
        <p className="text-sm text-muted-foreground mt-1">Generate, download, schedule. CSV today; PDF/Excel coming.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((r) => (
          <div key={r.id} className="border border-border bg-card p-5 hover:-translate-y-0.5 transition" data-testid={`report-${r.id}`}>
            <div className="flex items-start gap-3">
              <FileText size={28} weight="duotone" className="text-muted-foreground" />
              <div className="flex-1">
                <h3 className="font-heading font-bold">{r.name}</h3>
                <p className="text-xs text-muted-foreground mt-1">{r.description}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                data-testid={`download-${r.id}`}
                onClick={() => download(r.id)}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-2 bg-primary text-primary-foreground rounded font-semibold"
              >
                <DownloadSimple size={14} weight="bold" /> Download CSV
              </button>
              <button className="text-xs px-3 py-2 border border-border rounded hover:bg-accent text-muted-foreground" disabled>
                Schedule (coming soon)
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
