import { index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { salons } from "./salons";
import { clients } from "./clients";
import { services } from "./services";
import { memberships } from "./memberships";

export const APPOINTMENT_STATUSES = ["BOOKED", "CONFIRMED", "CANCELLED", "DONE", "NO_SHOW"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const appointmentStatusEnum = pgEnum("appointment_status", APPOINTMENT_STATUSES);

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "restrict" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    status: appointmentStatusEnum("status").$type<AppointmentStatus>().notNull().default("BOOKED"),
    notes: text("notes"),
    assignedMembershipId: uuid("assigned_membership_id").references(() => memberships.id, {
      onDelete: "set null",
    }),
    createdByMembershipId: uuid("created_by_membership_id").references(() => memberships.id, {
      onDelete: "set null",
    }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("appointments_salon_starts_status_idx").on(table.salonId, table.startsAt, table.status),
    index("appointments_client_starts_idx").on(table.clientId, table.startsAt),
  ]
);
