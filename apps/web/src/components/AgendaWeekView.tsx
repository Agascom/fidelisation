import type { Appointment } from "@/types";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/utils/cn";
import { APPOINTMENT_STATUS_STYLES, formatTime } from "@/components/AgendaDayView";

interface AgendaWeekViewProps {
  appointments: Appointment[];
  weekStart: Date;
  onDayClick?: (date: Date) => void;
  selectedDate?: string;
}

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0 = dimanche
  const diff = day === 0 ? -6 : 1 - day; // ramène au lundi
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function AgendaWeekView({ appointments, weekStart, onDayClick, selectedDate }: AgendaWeekViewProps) {
  const monday = startOfWeek(weekStart);
  const days: Date[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    days.push(d);
  }

  const getAppointmentsForDay = (day: Date): Appointment[] => {
    const key = toDateKey(day);
    return appointments
      .filter((appt) => toDateKey(new Date(appt.startsAt)) === key)
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  };

  const dayLabels = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  const todayKey = toDateKey(new Date());

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
      <div className="grid grid-cols-7 min-w-[700px]">
        {days.map((day, idx) => {
          const dayKey = toDateKey(day);
          const dayAppointments = getAppointmentsForDay(day);
          const isToday = dayKey === todayKey;
          const isSelected = dayKey === selectedDate;
          return (
            <div
              key={dayKey}
              className={cn(
                "border-r border-gray-100 last:border-r-0 min-h-[280px]",
                isSelected && "bg-brand-light/40"
              )}
            >
              {/* En-tête du jour */}
              <button
                type="button"
                onClick={() => onDayClick?.(day)}
                className={cn(
                  "w-full text-center py-2 border-b border-gray-100 transition-colors hover:bg-gray-50",
                  isToday && "bg-brand-light"
                )}
              >
                <span className="block text-xs font-medium text-gray-500">{dayLabels[idx]}</span>
                <span
                  className={cn(
                    "block text-lg font-semibold",
                    isToday ? "text-brand-dark" : "text-gray-900"
                  )}
                >
                  {day.getDate()}
                </span>
              </button>
              {/* Rendez-vous du jour */}
              <div className="p-1.5 space-y-1.5">
                {dayAppointments.length === 0 ? (
                  <div className="py-4 text-center">
                    <span className="text-xs text-gray-300">—</span>
                  </div>
                ) : (
                  dayAppointments.map((appt) => {
                    const style = APPOINTMENT_STATUS_STYLES[appt.status] ?? APPOINTMENT_STATUS_STYLES["BOOKED"];
                    return (
                      <div
                        key={appt.id}
                        className={cn("rounded-md border-l-4 px-2 py-1.5", style.bar)}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-gray-700">
                            {formatTime(appt.startsAt)}
                          </span>
                          <Badge variant="default" className={cn(style.badge, "text-[10px] px-1.5 py-0")}>
                            {style.label}
                          </Badge>
                        </div>
                        <p className="text-xs font-medium text-gray-900 truncate">
                          {appt.client ? `${appt.client.firstName ?? ""} ${appt.client.lastName ?? ""}`.trim() || "Client" : "Client"}
                        </p>
                        {appt.serviceName && (
                          <p className="text-[11px] text-gray-500 truncate">{appt.serviceName}</p>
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

export { startOfWeek, toDateKey };
