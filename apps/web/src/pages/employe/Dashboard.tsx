import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import {
  Users,
  Clock,
  Calendar,
  CreditCard,
  QrCode,
} from "lucide-react";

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

export function EmployeDashboard() {
  const stats = {
    clientsAujourdhui: 0,
    tamponsAjoutes: 0,
    rdvDuJour: 0,
    cartesScannees: 0,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Mon tableau de bord</h1>
        <p className="text-gray-600">
          Votre espace de travail quotidien chez FideliSalon.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          title="Clients aujourd'hui"
          value={stats.clientsAujourdhui}
          icon={Users}
          color="bg-blue-500"
        />
        <StatCard
          title="Tampons ajoutés"
          value={stats.tamponsAjoutes}
          icon={CreditCard}
          color="bg-green-500"
        />
        <StatCard
          title="Rendez-vous du jour"
          value={stats.rdvDuJour}
          icon={Calendar}
          color="bg-indigo-500"
        />
        <StatCard
          title="Cartes scannées"
          value={stats.cartesScannees}
          icon={QrCode}
          color="bg-purple-500"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div>
              <p className="text-sm text-gray-500">Actions rapides</p>
              <h3 className="text-lg font-bold text-gray-900">Caisse rapide</h3>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button variant="brand" className="w-full" onClick={() => {}}>
              <QrCode className="w-4 h-4 mr-2" /> Scanner une carte
            </Button>
            <Button variant="outline" className="w-full" onClick={() => {}}>
              <Users className="w-4 h-4 mr-2" /> Inscrire un client
            </Button>
            <Button variant="outline" className="w-full" onClick={() => {}}>
              <Calendar className="w-4 h-4 mr-2" /> Mon agenda
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <p className="text-sm text-gray-500">À venir</p>
              <h3 className="text-lg font-bold text-gray-900">Rendez-vous du jour</h3>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 flex items-center justify-center text-gray-400">
              Aucun rendez-vous prévu aujourd'hui.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
