import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/services/api";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { AgendaDayView } from "@/components/AgendaDayView";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSalon } from "@/hooks/useAuth";
import { toDateKey } from "@/components/AgendaWeekView";

export function EmployeAppointments() {
  const { activeSalonId } = useSalon();
  const [date, setDate] = useState(() => new Date());
  const dateKey = toDateKey(date);

  const { data, isLoading } = useQuery({
    queryKey: ["employe-appointments", activeSalonId, dateKey],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const res = await apiClient.getAppointments(activeSalonId, {
        date: dateKey,
        page: 1,
        limit: 50,
      });
      return res.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  const navigate = (direction: -1 | 1) => {
    const d = new Date(date);
    d.setDate(d.getDate() + direction);
    setDate(d);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const appointments = data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Mon agenda</h1>
          <p className="text-gray-600">
            Consultez les rendez-vous du salon pour la journée.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-md border border-gray-200 hover:bg-gray-50"
            title="Jour précédent"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={dateKey}
            onChange={(e) => {
              if (e.target.value) setDate(new Date(e.target.value + "T00:00:00"));
            }}
            className="input-field w-auto"
          />
          <button
            type="button"
            onClick={() => navigate(1)}
            className="p-2 rounded-md border border-gray-200 hover:bg-gray-50"
            title="Jour suivant"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-700 capitalize">
          {date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </span>
        <Badge variant="default">{appointments.length} rendez-vous</Badge>
      </div>

      {appointments.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12">
            <p className="text-gray-500">Aucun rendez-vous prévu pour cette journée.</p>
          </CardContent>
        </Card>
      ) : (
        <AgendaDayView appointments={appointments} />
      )}

      {!activeSalonId && (
        <Card>
          <CardContent className="text-center py-8">
            <p className="text-gray-500">Aucun salon sélectionné.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
