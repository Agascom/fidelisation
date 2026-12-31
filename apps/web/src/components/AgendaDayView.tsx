import type { Appointment } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/utils/cn";
import { CheckCircle, XCircle, UserX, Clock } from "lucide-react";

export const APPOINTMENT_STATUS_STYLES: Record<string, { label: string; badge: string; bar: string }> = {
  BOOKED: { label: "Prévu", badge: "bg-blue-100 text-blue-800", bar: "border-l-blue-500 bg-blue-50" },
  CONFIRMED: { label: "Confirmé", badge: "bg-green-100 text-green-800", bar: "border-l-green-500 bg-green-50" },
  DONE: { label: "Honoré", badge: "bg-gray-100 text-gray-800", bar: "border-l-gray-500 bg-gray-50" },
  CANCELLED: { label: "Annulé", badge: "bg-red-100 text-red-800", bar: "border-l-red-500 bg-red-50" },
  NO_SHOW: { label: "Absent", badge: "bg-amber-100 text-amber-800", bar: "border-l-amber-500 bg-amber-50" },
};

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

interface AgendaDayViewProps {
  appointments: Appointment[];
  openHour?: number;
  closeHour?: number;
  onStatusChange?: (appointment: Appointment, status: "CONFIRMED" | "DONE" | "CANCELLED" | "NO_SHOW") => void;
  pendingStatusId?: string | null;
}

export function AgendaDayView({
  appointments,
  openHour = 8,
  closeHour = 19,
  onStatusChange,
  pendingStatusId,
}: AgendaDayViewProps) {
  const hours: number[] = [];
  for (let h = openHour; h < closeHour; h++) hours.push(h);

  const getAppointmentsForHour = (hour: number): Appointment[] => {
    return appointments.filter((appt) => {
      const startHour = new Date(appt.startsAt).getHours();
      return startHour === hour;
    });
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
      <div className="divide-y divide-gray-100">
        {hours.map((hour) => {
          const hourAppointments = getAppointmentsForHour(hour);
          return (
            <div key={hour} className="flex min-h-[64px]">
              {/* Colonne heure */}
              <div className="w-16 flex-shrink-0 border-r border-gray-100 bg-gray-50 px-2 py-2">
                <span className="text-xs font-medium text-gray-500">
                  {String(hour).padStart(2, "0")}:00
                </span>
              </div>
              {/* Colonne créneaux */}
              <div className="flex-1 p-1.5 space-y-1.5">
                {hourAppointments.length === 0 ? (
                  <div className="h-full flex items-center px-2">
                    <span className="text-xs text-gray-300">—</span>
                  </div>
                ) : (
                  hourAppointments.map((appt) => {
                    const style = APPOINTMENT_STATUS_STYLES[appt.status] ?? APPOINTMENT_STATUS_STYLES["BOOKED"];
                    const isPending = pendingStatusId === appt.id;
                    return (
                      <div
                        key={appt.id}
                        className={cn(
                          "rounded-md border-l-4 px-3 py-2 flex items-center justify-between gap-2",
                          style.bar
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-gray-700">
                              {formatTime(appt.startsAt)}
                              {appt.endsAt ? ` – ${formatTime(appt.endsAt)}` : ""}
                            </span>
                            <Badge variant="default" className={style.badge}>
                              {style.label}
                            </Badge>
                          </div>
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {appt.client ? `${appt.client.firstName ?? ""} ${appt.client.lastName ?? ""}`.trim() || "Client" : "Client"}
                          </p>
                          <p className="text-xs text-gray-500 truncate">
                            {appt.serviceName || "Prestation"}
                            {appt.employee ? ` · ${appt.employee.fullName}` : ""}
                          </p>
                        </div>
                        {onStatusChange && appt.status !== "CANCELLED" && appt.status !== "DONE" && (
                          <div className="flex items-center gap-1 flex-shrink-0">
                            {appt.status === "BOOKED" && (
                              <button
                                type="button"
                                title="Confirmer"
                                disabled={isPending}
                                onClick={() => onStatusChange(appt, "CONFIRMED")}
                                className="p-1.5 rounded text-green-600 hover:bg-green-100 disabled:opacity-50"
                              >
                                <CheckCircle className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Honoré"
                              disabled={isPending}
                              onClick={() => onStatusChange(appt, "DONE")}
                              className="p-1.5 rounded text-gray-600 hover:bg-gray-200 disabled:opacity-50"
                            >
                              <Clock className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Absent"
                              disabled={isPending}
                              onClick={() => onStatusChange(appt, "NO_SHOW")}
                              className="p-1.5 rounded text-amber-600 hover:bg-amber-100 disabled:opacity-50"
                            >
                              <UserX className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Annuler"
                              disabled={isPending}
                              onClick={() => onStatusChange(appt, "CANCELLED")}
                              className="p-1.5 rounded text-red-600 hover:bg-red-100 disabled:opacity-50"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
