import { useState } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  QrCode,
  Calendar,
  LogOut,
  Menu,
  List,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/utils/cn";

const employeNavItems = [
  { name: "Mon tableau de bord", href: "/employe", icon: LayoutDashboard },
  { name: "Clients", href: "/employe/clients", icon: Users },
  { name: "Inscrire un client", href: "/employe/clients/inscrire", icon: Users },
  { name: "Rechercher un client", href: "/employe/clients/rechercher", icon: List },
  { name: "Scan QR Code", href: "/employe/scan", icon: QrCode },
  { name: "Ajouter un tampon", href: "/employe/tampon", icon: QrCode },
  { name: "Mon agenda", href: "/employe/agenda", icon: Calendar },
];

export function LayoutEmploye() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="flex h-screen bg-gray-50">
      <aside
        className={cn(
          "fixed left-0 top-0 h-full w-64 bg-white border-r border-gray-200 transition-transform duration-300 z-40",
          !sidebarOpen ? "-translate-x-full" : "translate-x-0"
        )}
      >
        <div className="flex items-center justify-between h-16 px-6 border-b border-gray-200">
          <span className="font-bold text-brand-dark text-lg">FideliSalon</span>
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="text-gray-400 hover:text-gray-600 md:hidden"
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>

        <nav className="px-4 space-y-1">
          {employeNavItems.map((item) => {
            const isActive = location.pathname.startsWith(item.href) && item.href !== "/employe"
              ? location.pathname === item.href || location.pathname.startsWith(item.href + "/")
              : location.pathname === item.href;
            return (
              <a
                key={item.name}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.href);
                  setSidebarOpen(false);
                }}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors",
                  isActive
                    ? "bg-brand-light text-brand-dark"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                )}
              >
                <item.icon className="w-5 h-5" />
                {item.name}
              </a>
            );
          })}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-gray-200 bg-white">
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 w-full px-4 py-3 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors"
          >
            <LogOut className="w-5 h-5" /> Déconnexion
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/20 md:hidden z-30"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex-1 flex flex-col overflow-hidden md:pl-0">
        <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="text-gray-500 hover:text-gray-700 md:hidden"
            >
              <Menu className="w-6 h-6" />
            </button>
            <h1 className="text-lg font-semibold text-gray-900 hidden sm:block">
              Employé — FideliSalon
            </h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden sm:block text-sm text-gray-600">
              {user?.email || "Utilisateur"}
            </span>
            <div className="w-8 h-8 rounded-full bg-brand-dark flex items-center justify-center text-white text-xs font-bold">
              {user?.firstName?.[0] || user?.email?.[0] || "U"}.toUpperCase()
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
