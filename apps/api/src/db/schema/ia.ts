import {
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { salons } from "./salons";
import { clients } from "./clients";
import { appointments } from "./appointments";

export const iaConversations = pgTable(
  "ia_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    appointmentId: uuid("appointment_id").references(() => appointments.id, {
      onDelete: "set null",
    }),
    messagesJson: jsonb("messages_json").notNull().default([]),
    status: text("status").notNull().default("en_cours"),
    confirmation: text("confirmation"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    sql`CREATE INDEX ia_conversations_salon_client_idx ON ia_conversations (salon_id, client_id)`,
    sql`CREATE INDEX ia_conversations_status_idx ON ia_conversations (status)`,
  ]
);
