import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/api";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import {
  Users,
  Clock,
  Calendar,
  CreditCard,
  TrendingUp,
  DollarSign,
} from "lucide-react";
import { useSalon } from "@/hooks/useAuth";
import { formatCurrencyXaf } from "@/utils/format";

interface StatCardProps {
  title: string;
  value: number | string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  subtitle?: string;
}

function StatCard({ title, value, icon: Icon, color, subtitle }: StatCardProps) {
  return (
    <Card className="p-5">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-500">{title}</p>
            <h3 className="text-2xl font-bold text-gray-900">{value}</h3>
            {subtitle && <p className="text-xs text-gray-400">{subtitle}</p>}
          </div>
          <div className={`p-3 rounded-lg ${color}`}>
            <Icon className="w-6 h-6 text-white" />
          </div>
        </div>
      </CardHeader>
    </Card>
  );
}

export function GerantDashboard() {
  const { activeSalonId } = useSalon();

  const { data, isLoading, error } = useQuery({
    queryKey: ["gerant-dashboard", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.getDashboardStats(activeSalonId);
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <span className="text-gray-500">Chargement…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-20">
        <p className="text-red-600">{error instanceof Error ? error.message : "Erreur inconnue"}</p>
      </div>
    );
  }

  const stats = data || {
    totalClients: 0,
    newClients: 0,
    activeClients: 0,
    visitsMonth: 0,
    appointmentsToday: 0,
    rewardsUsed: 0,
    revenueXaf: 0,
  };

  return (
    <div className="space-y-6">
      {!activeSalonId && (
        <div className="text-center py-20">
          <p className="text-gray-500">Aucun salon sélectionné.</p>
        </div>
      )}

      {activeSalonId && (
        <>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Tableau de bord — Gérant</h1>
            <p className="text-gray-600">
              Vue d'ensemble de l'activité de votre salon FideliSalon.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
            <StatCard
              title="Clients totaux"
              value={stats.totalClients}
              icon={Users}
              color="bg-blue-500"
            />
            <StatCard
              title="Nouveaux clients"
              value={stats.newClients}
              icon={Users}
              color="bg-green-500"
            />
            <StatCard
              title="Clients actifs"
              value={stats.activeClients}
              icon={Clock}
              color="bg-indigo-500"
            />
            <StatCard
              title="Visites ce mois"
              value={stats.visitsMonth}
              icon={Calendar}
              color="bg-purple-500"
            />
            <StatCard
              title="Rendez-vous aujourd'hui"
              value={stats.appointmentsToday}
              icon={Calendar}
              color="bg-orange-500"
            />
            <StatCard
              title="Récompenses utilisées"
              value={stats.rewardsUsed}
              icon={CreditCard}
              color="bg-emerald-500"
            />
            <StatCard
              title="Chiffre d'affaires"
              value={formatCurrencyXaf(stats.revenueXaf)}
              icon={DollarSign}
              color="bg-red-500"
            />
            <StatCard
              title="Évolution"
              value="+12%"
              icon={TrendingUp}
              color="bg-green-500"
              subtitle="Ce mois vs mois dernier"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="col-span-1 lg:col-span-2">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">Activité récente</p>
                    <h3 className="text-lg font-bold text-gray-900">Dernières visites</h3>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-64 flex items-center justify-center text-gray-400">
                  Aucune visite récente. Commencez par ajouter des clients.
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">Rendez-vous du jour</p>
                    <h3 className="text-lg font-bold text-gray-900">Agenda d'aujourd'hui</h3>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-64 flex items-center justify-center text-gray-400">
                  Aucun rendez-vous prévu aujourd'hui.
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
