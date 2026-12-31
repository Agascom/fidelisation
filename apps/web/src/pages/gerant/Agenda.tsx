import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { Dialog } from "@/components/ui/Dialog";
import { Badge } from "@/components/ui/Badge";
import { AgendaDayView } from "@/components/AgendaDayView";
import { AgendaWeekView, startOfWeek, toDateKey } from "@/components/AgendaWeekView";
import {
  Calendar,
  Plus,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  CalendarRange,
  Save,
} from "lucide-react";
import { useSalon } from "@/hooks/useAuth";
import type { Appointment } from "@/types";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const appointmentSchema = z.object({
  clientId: z.string().min(1, "Client requis"),
  assignedMembershipId: z.string().optional(),
  serviceId: z.string().optional(),
  startsAt: z.string().min(1, "Date de début requise."),
  endsAt: z.string().optional(),
  notes: z.string().optional(),
});

type AppointmentForm = z.infer<typeof appointmentSchema>;

type ViewMode = "day" | "week";

/** Convertit une valeur datetime-local en ISO avec offset Africa/Libreville (UTC+1). */
function toSalonIso(localValue: string): string {
  if (!localValue) return localValue;
  // datetime-local = "YYYY-MM-DDTHH:mm" ou "YYYY-MM-DDTHH:mm:ss"
  const base = localValue.length === 16 ? `${localValue}:00` : localValue;
  return `${base}+01:00`;
}

function formatDateLabel(date: Date, mode: ViewMode): string {
  if (mode === "day") {
    return date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
  const monday = startOfWeek(date);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return `Semaine du ${fmt(monday)} au ${fmt(sunday)} ${sunday.getFullYear()}`;
}

export function GerantAgenda() {
  const { activeSalonId } = useSalon();
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState<ViewMode>("day");
  const [date, setDate] = useState(() => new Date());
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);

  const dateKey = toDateKey(date);
  const weekStart = useMemo(() => startOfWeek(date), [date]);

  // Rendez-vous (jour ou semaine selon la vue)
  const { data: appointmentsData, isLoading } = useQuery({
    queryKey: ["appointments", activeSalonId, viewMode, dateKey, employeeFilter],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const res = await apiClient.getAppointments(activeSalonId, {
        date: viewMode === "day" ? dateKey : undefined,
        assignedMembershipId: employeeFilter || undefined,
        page: 1,
        limit: viewMode === "week" ? 100 : 50,
      });
      return res.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  // Pour la vue semaine, on charge la semaine complète
  const { data: weekAppointments } = useQuery({
    queryKey: ["appointments-week", activeSalonId, toDateKey(weekStart), employeeFilter],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const sunday = new Date(weekStart);
      sunday.setDate(weekStart.getDate() + 6);
      const results: Appointment[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        const res = await apiClient.getAppointments(activeSalonId, {
          date: toDateKey(d),
          assignedMembershipId: employeeFilter || undefined,
          page: 1,
          limit: 50,
        });
        results.push(...res.data);
      }
      return results;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId && viewMode === "week",
  });

  // Employés (adhésions)
  const { data: membershipsData } = useQuery({
    queryKey: ["agenda-memberships", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const res = await apiClient.getMemberships(activeSalonId);
      return res.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  // Clients
  const { data: clientsData } = useQuery({
    queryKey: ["agenda-clients", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const res = await apiClient.getClients(activeSalonId, { page: 1, limit: 100 });
      return res.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId && dialogOpen,
  });

  // Prestations
  const { data: servicesData } = useQuery({
    queryKey: ["agenda-services", activeSalonId],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      const res = await apiClient.getServices(activeSalonId);
      return res.data;
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId && dialogOpen,
  });

  // Créneaux disponibles
  const { data: slotsData } = useQuery({
    queryKey: ["available-slots", activeSalonId, dateKey, employeeFilter],
    queryFn: async () => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.getAvailableSlots(activeSalonId, dateKey, {
        assignedMembershipId: employeeFilter || undefined,
      });
    },
    enabled: !!apiClient.getAccessToken() && !!activeSalonId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: AppointmentForm) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.createAppointment(activeSalonId, {
        clientId: data.clientId,
        assignedMembershipId: data.assignedMembershipId || undefined,
        serviceId: data.serviceId || undefined,
        startsAt: toSalonIso(data.startsAt),
        endsAt: data.endsAt ? toSalonIso(data.endsAt) : undefined,
        notes: data.notes || undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["appointments-week"] });
      queryClient.invalidateQueries({ queryKey: ["available-slots"] });
      setError("");
      setSuccess("Rendez-vous créé avec succès.");
      setDialogOpen(false);
    },
    onError: (err: unknown) => {
      setError(
        err instanceof ApiError
          ? err.message
          : "Erreur lors de la création du rendez-vous."
      );
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "CONFIRMED" | "DONE" | "CANCELLED" | "NO_SHOW" }) => {
      if (!activeSalonId) throw new Error("Aucun salon sélectionné");
      return apiClient.updateAppointmentStatus(activeSalonId, id, status);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["appointments-week"] });
      queryClient.invalidateQueries({ queryKey: ["available-slots"] });
      setError("");
      setSuccess("Statut du rendez-vous mis à jour.");
      setPendingStatusId(null);
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Erreur lors de la mise à jour du statut.");
      setPendingStatusId(null);
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<AppointmentForm>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: { clientId: "", assignedMembershipId: "", serviceId: "", startsAt: "", endsAt: "", notes: "" },
  });

  const openCreate = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    reset({
      clientId: "",
      assignedMembershipId: employeeFilter || "",
      serviceId: "",
      startsAt: `${dateKey}T${hh}:${mm}`,
      endsAt: "",
      notes: "",
    });
    setDialogOpen(true);
  };

  const navigate = (direction: -1 | 1) => {
    const d = new Date(date);
    if (viewMode === "day") {
      d.setDate(d.getDate() + direction);
    } else {
      d.setDate(d.getDate() + direction * 7);
    }
    setDate(d);
  };

  const goToday = () => setDate(new Date());

  const handleStatusChange = (appt: Appointment, status: "CONFIRMED" | "DONE" | "CANCELLED" | "NO_SHOW") => {
    setPendingStatusId(appt.id);
    statusMutation.mutate({ id: appt.id, status });
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><span className="text-gray-500">Chargement…</span></div>;
  }

  const employees = membershipsData || [];
  const clients = clientsData || [];
  const services = servicesData || [];
  const displayedAppointments = viewMode === "week" ? (weekAppointments || []) : (appointmentsData || []);
  const availableSlots = slotsData?.slots ?? [];
  const freeSlots = availableSlots.filter((s) => s.available);

  return (
    <div className="space-y-6">
      {!activeSalonId && (
        <div className="text-center py-20">
          <p className="text-gray-500">Aucun salon sélectionné.</p>
        </div>
      )}

      {activeSalonId && (
        <>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Agenda des rendez-vous</h1>
              <p className="text-gray-600">
                Gérez les rendez-vous de votre salon et consultez les disponibilités.
              </p>
            </div>
            <Button onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" /> Nouveau rendez-vous
            </Button>
          </div>

          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          {/* Barre de contrôle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {/* Sélecteur de vue */}
              <div className="flex rounded-lg border border-gray-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setViewMode("day")}
                  className={cnBtn(viewMode === "day")}
                >
                  <Calendar className="w-4 h-4 mr-1.5" /> Jour
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("week")}
                  className={cnBtn(viewMode === "week")}
                >
                  <CalendarRange className="w-4 h-4 mr-1.5" /> Semaine
                </button>
              </div>

              {/* Navigation date */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  className="p-2 rounded-md border border-gray-200 hover:bg-gray-50"
                  title={viewMode === "day" ? "Jour précédent" : "Semaine précédente"}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <Button variant="outline" size="sm" onClick={goToday}>
                  Aujourd&apos;hui
                </Button>
                <button
                  type="button"
                  onClick={() => navigate(1)}
                  className="p-2 rounded-md border border-gray-200 hover:bg-gray-50"
                  title={viewMode === "day" ? "Jour suivant" : "Semaine suivante"}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <span className="text-sm font-medium text-gray-700 capitalize">
                {formatDateLabel(date, viewMode)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateKey}
                onChange={(e) => {
                  if (e.target.value) setDate(new Date(e.target.value + "T00:00:00"));
                }}
                className="input-field w-auto"
              />
              {/* Filtre employé */}
              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="input-field w-auto"
              >
                <option value="">Tous les employés</option>
                {employees.map((m) => (
                  <option key={m.id} value={m.id}>{m.fullName}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Vue principale */}
            <div className="lg:col-span-3">
              {viewMode === "day" ? (
                <AgendaDayView
                  appointments={appointmentsData || []}
                  onStatusChange={handleStatusChange}
                  pendingStatusId={pendingStatusId}
                />
              ) : (
                <AgendaWeekView
                  appointments={weekAppointments || []}
                  weekStart={weekStart}
                  selectedDate={dateKey}
                  onDayClick={(d) => {
                    setDate(d);
                    setViewMode("day");
                  }}
                />
              )}
            </div>

            {/* Colonne disponibilités */}
            <div className="lg:col-span-1">
              <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
                <div className="px-4 py-3 border-b border-gray-100">
                  <p className="text-xs text-gray-500 uppercase">Disponibilités</p>
                  <h3 className="text-base font-bold text-gray-900">Créneaux libres</h3>
                  {employeeFilter && (
                    <p className="text-xs text-gray-500 mt-1">
                      {employees.find((m) => m.id === employeeFilter)?.fullName || "Employé"}
                    </p>
                  )}
                </div>
                <div className="p-4 max-h-[420px] overflow-y-auto">
                  {freeSlots.length === 0 ? (
                    <p className="text-sm text-gray-500 text-center py-4">
                      Aucun créneau libre pour cette journée.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {freeSlots.map((slot) => (
                        <button
                          key={slot.start}
                          type="button"
                          onClick={() => {
                            const slotDate = new Date(slot.start);
                            const hh = String(slotDate.getHours()).padStart(2, "0");
                            const mm = String(slotDate.getMinutes()).padStart(2, "0");
                            reset({
                              clientId: "",
                              assignedMembershipId: employeeFilter || "",
                              serviceId: "",
                              startsAt: `${dateKey}T${hh}:${mm}`,
                              endsAt: "",
                              notes: "",
                            });
                            setDialogOpen(true);
                          }}
                          className="w-full flex items-center justify-between p-2 border border-gray-200 rounded-md hover:bg-green-50 hover:border-green-300 transition-colors"
                        >
                          <span className="text-sm text-gray-700">
                            {new Date(slot.start).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                          </span>
                          <Badge variant="success">Libre</Badge>
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-gray-400 mt-4">
                    Fuseau horaire : Africa/Libreville (UTC+1)
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Dialog création de rendez-vous */}
          <Dialog
            isOpen={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title="Nouveau rendez-vous"
          >
            <form onSubmit={handleSubmit((data) => {
              createMutation.mutate(data);
            })} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Client</label>
                <select {...register("clientId")} className="input-field">
                  <option value="">— Sélectionner un client —</option>
                  {clients.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName} — {c.phoneE164}
                    </option>
                  ))}
                </select>
                {errors.clientId && <p className="text-sm text-red-600">{errors.clientId.message}</p>}
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Employé (optionnel)</label>
                <select {...register("assignedMembershipId")} className="input-field">
                  <option value="">— Sans affectation —</option>
                  {employees.map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Prestation (optionnelle)</label>
                <select {...register("serviceId")} className="input-field">
                  <option value="">— Sélectionner une prestation —</option>
                  {services.map((s: any) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Début</label>
                  <Input type="datetime-local" {...register("startsAt")} />
                  {errors.startsAt && <p className="text-sm text-red-600">{errors.startsAt.message}</p>}
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Fin (optionnelle)</label>
                  <Input type="datetime-local" {...register("endsAt")} />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Notes (optionnelles)</label>
                <Input {...register("notes")} placeholder="Remarques…" />
              </div>

              <div className="pt-4 border-t border-gray-200 flex items-center justify-end">
                <Button variant="outline" type="button" onClick={() => setDialogOpen(false)}>
                  Annuler
                </Button>
                <Button
                  variant="brand"
                  type="submit"
                  disabled={createMutation.isPending}
                  leftIcon={<Save className="w-4 h-4 mr-2" />}
                >
                  Créer le rendez-vous
                </Button>
              </div>
            </form>
          </Dialog>
        </>
      )}
    </div>
  );
}

function cnBtn(active: boolean): string {
  return [
    "flex items-center px-3 py-2 text-sm font-medium transition-colors",
    active ? "bg-brand-dark text-white" : "bg-white text-gray-600 hover:bg-gray-50",
  ].join(" ");
}
