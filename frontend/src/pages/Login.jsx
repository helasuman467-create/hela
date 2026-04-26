import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { formatErr } from "@/lib/api";
import { ArrowRight, Buildings } from "@phosphor-icons/react";

const QUICK = [
  { email: "admin@gstrecon.in", pw: "admin123", role: "Super Admin" },
  { email: "manager@gstrecon.in", pw: "manager123", role: "GST Manager" },
  { email: "analyst@gstrecon.in", pw: "analyst123", role: "Tax Analyst" },
  { email: "auditor@gstrecon.in", pw: "auditor123", role: "External Auditor" },
  { email: "vendor@gstrecon.in", pw: "vendor123", role: "Vendor User" },
];

export default function Login() {
  const { login, user } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("admin@gstrecon.in");
  const [password, setPassword] = useState("admin123");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { if (user && user.email) nav("/dashboard"); }, [user, nav]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await login(email.trim(), password);
      nav("/dashboard");
    } catch (e) {
      setErr(formatErr(e.response?.data?.detail) || e.message);
    } finally { setBusy(false); }
  };

  const quickPick = (q) => { setEmail(q.email); setPassword(q.pw); };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left: branding panel */}
      <div className="hidden lg:flex flex-col justify-between bg-foreground text-background p-12 relative overflow-hidden">
        <div className="grid-bg absolute inset-0 opacity-10" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-background text-foreground flex items-center justify-center font-heading font-black text-xl">G</div>
            <div>
              <div className="font-heading font-black text-xl tracking-tight">GST RECON</div>
              <div className="text-[10px] uppercase tracking-[0.3em] opacity-60">Enterprise Compliance OS</div>
            </div>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="font-heading text-5xl font-black tracking-tight leading-none mb-6">
            Reconcile<br />without compromise.
          </h1>
          <p className="text-base opacity-70 leading-relaxed">
            Match GSTR-2A/2B against your purchase register at scale. Surface ITC at risk,
            flag mismatches, and ship audit-ready reports — across hundreds of GSTINs.
          </p>
          <div className="mt-10 grid grid-cols-3 gap-6 text-sm">
            <div>
              <div className="font-mono text-3xl font-semibold">10K+</div>
              <div className="text-xs opacity-60 uppercase tracking-widest mt-1">Invoices live</div>
            </div>
            <div>
              <div className="font-mono text-3xl font-semibold">50</div>
              <div className="text-xs opacity-60 uppercase tracking-widest mt-1">Vendors</div>
            </div>
            <div>
              <div className="font-mono text-3xl font-semibold">8</div>
              <div className="text-xs opacity-60 uppercase tracking-widest mt-1">States</div>
            </div>
          </div>
        </div>
        <div className="relative text-xs opacity-50 flex items-center gap-2">
          <Buildings size={14} weight="bold" /> Built for enterprise tax teams • SOC2-ready audit trail
        </div>
      </div>

      {/* Right: login form */}
      <div className="flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <div className="lg:hidden mb-8 flex items-center gap-2">
            <div className="w-9 h-9 bg-primary text-primary-foreground flex items-center justify-center font-heading font-black">G</div>
            <span className="font-heading font-black tracking-tight text-lg">GST RECON</span>
          </div>
          <div className="text-xs uppercase tracking-[0.25em] text-muted-foreground mb-2">Sign in</div>
          <h2 className="font-heading text-3xl font-bold tracking-tight mb-8">Welcome back</h2>

          <form onSubmit={onSubmit} className="space-y-4" data-testid="login-form">
            <div>
              <label className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Email</label>
              <input
                data-testid="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-foreground"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Password</label>
              <input
                data-testid="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-foreground"
                required
              />
            </div>
            {err && <div className="text-xs text-destructive" data-testid="login-error">{err}</div>}
            <button
              data-testid="login-submit"
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 bg-primary text-primary-foreground py-2.5 rounded-md font-semibold text-sm hover:opacity-90 transition disabled:opacity-50"
            >
              {busy ? "Signing in…" : "Sign in"} <ArrowRight size={16} weight="bold" />
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-border">
            <div className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground mb-3">Demo accounts</div>
            <div className="grid grid-cols-1 gap-1.5">
              {QUICK.map((q) => (
                <button
                  key={q.email}
                  data-testid={`quick-login-${q.role.toLowerCase().replace(/\s+/g, "-")}`}
                  onClick={() => quickPick(q)}
                  type="button"
                  className="text-left text-xs px-3 py-2 border border-border rounded hover:bg-accent transition flex items-center justify-between"
                >
                  <span className="font-semibold">{q.role}</span>
                  <span className="font-mono text-muted-foreground">{q.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
