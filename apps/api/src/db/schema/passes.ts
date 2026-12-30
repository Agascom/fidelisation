import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  PASS_STATUSES,
  type PassStatus,
} from "@fideli/shared";
import { salons } from "./salons";
import { clients } from "./clients";
import { services } from "./services";
import { memberships } from "./memberships";

export const passStatusEnum = pgEnum("pass_status", PASS_STATUSES);

/** Catalogue des forfaits / cartes d'abonnement prépayés du salon. */
export const passPlans = pgTable(
  "pass_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    description: text("description"),
    sessionLabel: text("session_label").notNull().default("séance"),
    sessionCount: integer("session_count").notNull(),
    validityDays: integer("validity_days").notNull(),
    priceXaf: integer("price_xaf").notNull().default(0),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "restrict" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("pass_plans_salon_active_idx").on(table.salonId, table.isActive)]
);

/** Forfait prépayé détenu par un client (séances restantes + date de fin). */
export const clientPasses = pgTable(
  "client_passes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => passPlans.id, { onDelete: "restrict" }),
    planName: text("plan_name").notNull(),
    sessionLabel: text("session_label").notNull(),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "restrict" }),
    totalSessions: integer("total_sessions").notNull(),
    remainingSessions: integer("remaining_sessions").notNull(),
    priceXaf: integer("price_xaf").notNull().default(0),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    status: passStatusEnum("status").$type<PassStatus>().notNull().default("ACTIVE"),
    notes: text("notes"),
    createdByMembershipId: uuid("created_by_membership_id").references(() => memberships.id, {
      onDelete: "restrict",
    }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("client_passes_salon_client_idx").on(table.salonId, table.clientId),
    index("client_passes_salon_status_expires_idx").on(table.salonId, table.status, table.expiresAt),
  ]
);
