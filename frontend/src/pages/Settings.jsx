import { useEffect, useState } from "react";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { FloppyDisk, ArrowsClockwise } from "@phosphor-icons/react";

export default function Settings() {
  const { user } = useAuth();
  const [settings, setSettings] = useState({ tolerance_amount: 1, tolerance_pct: 0.01, company_gstins: ["27AAACT2727Q1ZZ"] });
  const [users, setUsers] = useState([]);
  const [saved, setSaved] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState("");

  useEffect(() => {
    api.get("/settings").then(({ data }) => setSettings({ ...settings, ...data }));
    if (user?.role === "super_admin") api.get("/users").then(({ data }) => setUsers(data.items));
    // eslint-disable-next-line
  }, []);

  const save = async () => {
    await api.put("/settings", settings);
    setSaved(true); setTimeout(() => setSaved(false), 2000);
  };

  const sync = async () => {
    setSyncing(true);
    try {
      const { data } = await api.post("/gstn/sync");
      setSyncMsg(data.message);
    } catch (e) { setSyncMsg(e.response?.data?.detail || e.message); }
    finally { setSyncing(false); }
  };

  return (
    <div className="p-8 space-y-8 max-w-4xl" data-testid="settings-page">
      <div>
        <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Configuration</div>
        <h1 className="font-heading text-4xl font-black tracking-tight mt-1">Settings</h1>
      </div>

      <section className="border border-border bg-card p-6">
        <h2 className="font-heading font-bold mb-4">Tolerance Rules</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs uppercase tracking-widest text-muted-foreground">Amount tolerance (₹)</label>
            <input
              data-testid="tolerance-amount"
              type="number" step="0.01"
              value={settings.tolerance_amount}
              onChange={(e) => setSettings({ ...settings, tolerance_amount: parseFloat(e.target.value) })}
              className="mt-1 w-full px-3 py-2 border border-border rounded bg-background"
            />
          </div>
          <div>
            <label className="text-xs uppercase tracking-widest text-muted-foreground">Tax rate tolerance (%)</label>
            <input
              data-testid="tolerance-pct"
              type="number" step="0.001"
              value={settings.tolerance_pct}
              onChange={(e) => setSettings({ ...settings, tolerance_pct: parseFloat(e.target.value) })}
              className="mt-1 w-full px-3 py-2 border border-border rounded bg-background"
            />
          </div>
        </div>
        <button
          data-testid="save-settings"
          onClick={save}
          className="mt-4 inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold rounded"
        >
          <FloppyDisk size={14} weight="bold" /> Save Settings
        </button>
        {saved && <span className="ml-3 text-xs text-[hsl(var(--success))]">Saved.</span>}
      </section>

      <section className="border border-border bg-card p-6">
        <h2 className="font-heading font-bold mb-2">GSTN Portal Sync</h2>
        <p className="text-xs text-muted-foreground mb-4">
          Pulls latest GSTR-2B from the GSTN portal. Currently mocked — supply GSP credentials in .env to enable live mode.
        </p>
        <button
          data-testid="gstn-sync"
          onClick={sync}
          disabled={syncing}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm border border-border rounded hover:bg-accent disabled:opacity-50"
        >
          <ArrowsClockwise size={14} weight="bold" className={syncing ? "animate-spin" : ""} />
          {syncing ? "Syncing…" : "Sync from GSTN (Mock)"}
        </button>
        {syncMsg && <div className="text-xs text-muted-foreground mt-2">{syncMsg}</div>}
      </section>

      {user?.role === "super_admin" && (
        <section className="border border-border bg-card p-6">
          <h2 className="font-heading font-bold mb-4">User Management</h2>
          <table className="w-full text-sm" data-testid="users-table">
            <thead className="text-[10px] uppercase tracking-widest text-muted-foreground">
              <tr className="border-b border-border">
                <th className="text-left py-2">Name</th>
                <th className="text-left py-2">Email</th>
                <th className="text-left py-2">Role</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.email} className="border-b border-border">
                  <td className="py-2 font-semibold">{u.name}</td>
                  <td className="py-2 font-mono text-xs">{u.email}</td>
                  <td className="py-2 text-xs">
                    <span className="px-2 py-0.5 bg-accent rounded">{u.role}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
