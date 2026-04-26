import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import {
  House, Upload, ArrowsLeftRight, Storefront, ChartBar, FileText,
  Gear, SignOut, Sun, Moon, ScalesIcon, ShieldCheck,
} from "@phosphor-icons/react";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: House },
  { to: "/reconciliation", label: "Reconciliation", icon: ArrowsLeftRight },
  { to: "/itc", label: "ITC Dashboard", icon: ScalesIcon },
  { to: "/vendors", label: "Vendor Hub", icon: Storefront },
  { to: "/upload", label: "Upload Center", icon: Upload },
  { to: "/reports", label: "Reports", icon: FileText },
  { to: "/audit", label: "Audit", icon: ShieldCheck, roles: ["super_admin", "auditor", "gst_manager"] },
  { to: "/settings", label: "Settings", icon: Gear, roles: ["super_admin"] },
];

export default function AppLayout({ children }) {
  const { user, logout, theme, setTheme } = useAuth();
  const nav = useNavigate();

  const filtered = NAV.filter((n) => !n.roles || n.roles.includes(user?.role));

  const onLogout = async () => { await logout(); nav("/login"); };

  return (
    <div className="flex min-h-screen">
      <aside data-testid="app-sidebar" className="w-60 shrink-0 border-r border-border bg-card flex flex-col">
        <div className="px-5 py-5 border-b border-border">
          <Link to="/dashboard" className="flex items-center gap-2">
            <div className="w-8 h-8 bg-primary text-primary-foreground flex items-center justify-center font-heading font-black">G</div>
            <div>
              <div className="font-heading font-black tracking-tight leading-none">GST&nbsp;RECON</div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mt-0.5">Compliance OS</div>
            </div>
          </Link>
        </div>
        <nav className="flex-1 py-3">
          {filtered.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              data-testid={`nav-${label.toLowerCase().replace(/\s+/g, "-")}`}
              className={({ isActive }) =>
                `flex items-center gap-3 px-5 py-2.5 text-sm transition-colors border-l-2 ${
                  isActive
                    ? "bg-accent text-foreground border-l-foreground font-semibold"
                    : "text-muted-foreground border-l-transparent hover:bg-accent/60 hover:text-foreground"
                }`
              }
            >
              <Icon size={18} weight="bold" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-border px-5 py-4">
          <div className="flex items-center justify-between mb-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{user?.name}</div>
              <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{user?.role?.replace(/_/g, " ")}</div>
            </div>
            <button
              data-testid="theme-toggle"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="p-1.5 rounded hover:bg-accent text-muted-foreground"
              title="Toggle theme"
            >
              {theme === "dark" ? <Sun size={16} weight="bold" /> : <Moon size={16} weight="bold" />}
            </button>
          </div>
          <button
            data-testid="logout-btn"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 text-xs px-3 py-2 border border-border rounded hover:bg-accent transition-colors"
          >
            <SignOut size={14} weight="bold" /> Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 overflow-x-hidden">{children}</main>
    </div>
  );
}
