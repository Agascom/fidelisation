import { useState } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  CreditCard,
  Calendar,
  ShoppingBag,
  List,
  Settings,
  LogOut,
  Menu,
  QrCode,
  ChevronDown,
  Building2,
} from "lucide-react";
import { useAuth, useSalon } from "@/hooks/useAuth";
import { cn } from "@/utils/cn";
import { type Membership } from "@/types";

const gerantNavItems = [
  { name: "Tableau de bord", href: "/gerant", icon: LayoutDashboard },
  { name: "Clients", href: "/gerant/clients", icon: Users },
  { name: "Caisse & Fidélité", href: "/gerant/caisse", icon: QrCode },
  { name: "Cartes de fidélité", href: "/gerant/cartes", icon: CreditCard },
  { name: "Forfaits", href: "/gerant/forfaits", icon: ShoppingBag },
  { name: "Forfaits clients", href: "/gerant/forfaits-clients", icon: Users },
  { name: "Prestations", href: "/gerant/prestations", icon: List },
  { name: "Agenda", href: "/gerant/agenda", icon: Calendar },
  { name: "Employés", href: "/gerant/employes", icon: Users },
  { name: "Historique des ventes", href: "/gerant/ventes", icon: ShoppingBag },
  { name: "Paramètres", href: "/gerant/parametres", icon: Settings },
];

export function LayoutGerant() {
  const { user, logout, memberships } = useAuth();
  const { activeSalonId, setActiveSalonId, availableSalons } = useSalon();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const handleSalonChange = (salonId: string) => {
    setActiveSalonId(salonId);
  };

  const activeMembership = availableSalons.find((m: Membership) => m.salonId === activeSalonId);

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Barre latérale */}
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

        {/* Sélecteur de salon dans la barre latérale */}
        {availableSalons.length > 0 && (
          <div className="p-4 border-b border-gray-200 bg-gray-50">
            <label className="text-xs font-semibold text-gray-500 uppercase mb-2 px-2">
              Salon actif
            </label>
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-medium text-gray-900 truncate max-w-[120px]">
                {activeMembership ? activeMembership.salonId.slice(0, 8) + "…" : "—"}
              </span>
              <ChevronDown className="w-4 h-4 text-gray-400" />
            </div>
          </div>
        )}

        <nav className="px-4 space-y-1">
          {gerantNavItems.map((item) => {
            const isActive = location.pathname.startsWith(item.href) && item.href !== "/gerant"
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

      {/* Contenu principal */}
      <div className="flex-1 flex flex-col overflow-hidden md:pl-0">
        {/* Barre supérieure */}
        <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="text-gray-500 hover:text-gray-700 md:hidden"
            >
              <Menu className="w-6 h-6" />
            </button>
            <h1 className="text-lg font-semibold text-gray-900 hidden sm:block">
              Gérant — FideliSalon
            </h1>
          </div>
          <div className="flex items-center gap-4">
            {availableSalons.length > 1 && (
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
                <Building2 className="w-4 h-4 text-gray-500" />
                <select
                  value={activeSalonId || ""}
                  onChange={(e) => handleSalonChange(e.target.value)}
                  className="text-sm text-gray-700 bg-transparent focus:outline-none cursor-pointer"
                >
                  {availableSalons.map((m: Membership) => (
                    <option key={m.membershipId} value={m.salonId}>
                      {m.salonName || `Salon ${m.salonId.slice(0, 8)}…`} ({m.role})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-gray-400 ml-1" />
              </div>
            )}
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
