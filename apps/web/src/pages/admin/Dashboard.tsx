import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/api";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import {
  Users,
  Building2,
  CreditCard,
  AlertCircle,
  Clock,
  TrendingUp,
} from "lucide-react";
import { formatCurrencyXaf, formatDateFr } from "@/utils/format";
import { cn } from "@/utils/cn";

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
          <div className={cn("p-3 rounded-lg", color)}>
            <Icon className="w-6 h-6 text-white" />
          </div>
        </div>
      </CardHeader>
    </Card>
  );
}

interface BarChartProps {
  data: Array<{ label: string; value: number }>;
}

function BarChart({ data }: BarChartProps) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="space-y-3">
      {data.map((d) => {
        const pct = max > 0 ? (d.value / max) * 100 : 0;
        return (
          <div key={d.label} className="flex items-center gap-3">
            <span className="w-16 text-xs text-gray-500">{d.label}</span>
            <div className="flex-1 bg-gray-200 rounded-full h-2">
              <div
                className="bg-brand-dark h-2 rounded-full transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="w-8 text-xs text-gray-900 font-medium">{d.value}</span>
          </div>
        );
      })}
    </div>
  );
}

export function AdminDashboard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: async () => {
      const res = await fetch(`${apiClient.getBaseUrl()}/api/v1/admin/stats`, {
        headers: { Authorization: `Bearer ${apiClient.getAccessToken()}` },
      });
      if (!res.ok) throw new Error("Erreur de chargement des statistiques");
      return res.json();
    },
    enabled: !!apiClient.getAccessToken(),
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

  const stats = data?.stats || data || {
    totalSalons: 0,
    activeSalons: 0,
    suspendedSalons: 0,
    activeSubscriptions: 0,
    expiredSubscriptions: 0,
    newSalons: 0,
  };

  const evolutionData = data?.evolution || [
    { label: "Lun", value: stats.newSalons > 0 ? Math.floor(stats.newSalons / 7) : 0 },
    { label: "Mar", value: stats.newSalons > 0 ? Math.floor(stats.newSalons / 7) : 0 },
    { label: "Mer", value: stats.newSalons > 0 ? Math.floor(stats.newSalons / 7) : 0 },
    { label: "Jeu", value: stats.newSalons > 0 ? Math.floor(stats.newSalons / 7) : 0 },
    { label: "Ven", value: stats.newSalons > 0 ? Math.floor(stats.newSalons / 7) : 0 },
    { label: "Sam", value: Math.floor(stats.newSalons / 7) },
    { label: "Dim", value: Math.floor(stats.newSalons / 7) },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Vue d'ensemble — Super Admin</h1>
        <p className="text-gray-600">
          Bienvenue sur votre console d'administration FideliSalon.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard
          title="Salons totaux"
          value={stats.totalSalons}
          icon={Building2}
          color="bg-blue-500"
        />
        <StatCard
          title="Salons actifs"
          value={stats.activeSalons}
          icon={Users}
          color="bg-green-500"
        />
        <StatCard
          title="Salons suspendus"
          value={stats.suspendedSalons}
          icon={AlertCircle}
          color="bg-amber-500"
        />
        <StatCard
          title="Abonnements actifs"
          value={stats.activeSubscriptions}
          icon={CreditCard}
          color="bg-green-500"
        />
        <StatCard
          title="Abonnements expirés"
          value={stats.expiredSubscriptions}
          icon={Clock}
          color="bg-red-500"
        />
        <StatCard
          title="Nouveaux salons"
          value={stats.newSalons}
          icon={TrendingUp}
          color="bg-blue-500"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="col-span-1 lg:col-span-2">
          <CardHeader
            title="Évolution des inscriptions"
            description="Ce mois-ci"
          />
          <CardContent>
            <div className="h-64">
              <BarChart data={evolutionData} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            title="Dernières activités"
            description="Journaux récents"
          />
          <CardContent>
            <div className="text-gray-400 text-sm text-center py-8">
              Consultez la page Journaux pour le suivi administratif détaillé.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
