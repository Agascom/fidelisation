import { useSyncExternalStore, type ReactNode } from "react";
import "./admin.css";
import { getSession, logout, subscribeSession, type AuthUser } from "./api";
import { AccountScreen } from "./Account";
import { ApiExplorerScreen } from "./ApiExplorer";
import { LoginScreen } from "./Login";
import { OverviewScreen } from "./Overview";
import { SalonsSection } from "./SalonsSection";
import { SalonWorkspace } from "./SalonWorkspace";
import { SystemScreen } from "./System";
import { navigate, useHash } from "./ui";

type AdminView = "overview" | "salons" | "salon" | "api" | "account" | "system";

interface ParsedAdminRoute {
  view: AdminView;
  salonId?: string;
  tab?: string;
  sub?: string;
}

/** Analyse le hash `#admin/...` (routage sans dépendance, compatible hébergement statique). */
export function parseAdminHash(hash: string): ParsedAdminRoute {
  const clean = hash.replace(/^#\/?/, "");
  const parts = clean.split("/").filter(Boolean).map((part) => decodeURIComponent(part));
  if (parts[0] !== "admin") return { view: "overview" };
  const section = parts[1];
  if (section === "salons") {
    const salonId = parts[2];
    if (salonId) {
      return {
        view: "salon",
        salonId,
        tab: parts[3] ?? "overview",
        ...(parts[4] ? { sub: parts[4] } : {}),
      };
    }
    return { view: "salons" };
  }
  if (section === "api") return { view: "api" };
  if (section === "account") return { view: "account" };
  if (section === "system") return { view: "system" };
  return { view: "overview" };
}

const NAV_ITEMS: Array<{ view: AdminView; label: string; hash: string }> = [
  { view: "overview", label: "Vue d'ensemble", hash: "#admin" },
  { view: "salons", label: "Salons", hash: "#admin/salons" },
  { view: "api", label: "Explorateur d'API", hash: "#admin/api" },
  { view: "account", label: "Mon compte", hash: "#admin/account" },
  { view: "system", label: "Système", hash: "#admin/system" },
];

function NotSuperAdminScreen({ user }: { user: AuthUser }): ReactNode {
  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <span className="brand-mark">F</span>
          <div>
            <h1>Accès refusé</h1>
            <p className="muted">Console Super Admin</p>
          </div>
        </div>
        <p className="login-intro">
          Le compte <strong>{user.email}</strong> n'est pas super administrateur. Cette console est
          réservée aux comptes disposant du rôle super admin (les routes <code>/api/v1/admin/*</code>{" "}
          renverraient <code>SUPER_ADMIN_ONLY</code>).
        </p>
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={() => {
            void logout();
          }}
        >
          Se déconnecter
        </button>
        <p className="login-footer">
          <a href="./">← Retour à la carte client</a>
        </p>
      </div>
    </div>
  );
}

/** Application web du super administrateur : toutes les routes API depuis le navigateur. */
export default function AdminApp(): ReactNode {
  const session = useSyncExternalStore(subscribeSession, getSession, getSession);
  const hash = useHash();

  if (!session) return <LoginScreen />;
  const user = session.user;
  if (!user.isSuperAdmin) return <NotSuperAdminScreen user={user} />;

  const route = parseAdminHash(hash);
  const activeNav: AdminView = route.view === "salon" ? "salons" : route.view;
  const currentNavLabel = NAV_ITEMS.find((item) => item.view === activeNav)?.label ?? "Super Admin";

  const renderRoute = (): ReactNode => {
    switch (route.view) {
      case "salons":
        return <SalonsSection />;
      case "salon":
        return (
          <SalonWorkspace
            salonId={route.salonId ?? ""}
            tab={route.tab ?? "overview"}
            sub={route.sub}
          />
        );
      case "api":
        return <ApiExplorerScreen />;
      case "account":
        return <AccountScreen user={user} />;
      case "system":
        return <SystemScreen />;
      case "overview":
      default:
        return <OverviewScreen />;
    }
  };

  const handleLogout = (): void => {
    void logout().then(() => {
      navigate("#admin");
    });
  };

  return (
    <div className="admin-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark">F</span>
          <div>
            <strong>FideliSalon</strong>
            <span>Super Admin</span>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label="Navigation principale">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.view}
              type="button"
              className={`nav-item ${activeNav === item.view ? "nav-item-active" : ""}`}
              onClick={() => navigate(item.hash)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <strong>{user.fullName}</strong>
            <span>{user.email}</span>
          </div>
          <button type="button" className="btn btn-sm btn-block" onClick={handleLogout}>
            Se déconnecter
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="topbar">
          <div className="topbar-title">
            {route.view === "salon" ? `${currentNavLabel} · Espace salon` : currentNavLabel}
          </div>
          <div className="topbar-actions">
            <a className="btn btn-ghost btn-sm" href="./">
              Carte client ↗
            </a>
          </div>
        </header>
        <main className="admin-content">{renderRoute()}</main>
      </div>
    </div>
  );
}
