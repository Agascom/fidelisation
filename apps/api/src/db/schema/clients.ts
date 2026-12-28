import { type AnyPgColumn } from "drizzle-orm/pg-core";
import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { CLIENT_STATUSES, type ClientStatus } from "@fideli/shared";
import { salons } from "./salons";

export const clientStatusEnum = pgEnum("client_status", CLIENT_STATUSES);

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    clientNumber: integer("client_number").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name"),
    phoneE164: text("phone_e164").notNull(),
    referralCode: text("referral_code").notNull(),
    referredByClientId: uuid("referred_by_client_id").references((): AnyPgColumn => clients.id, {
      onDelete: "restrict",
    }),
    status: clientStatusEnum("status").$type<ClientStatus>().notNull().default("ACTIVE"),
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
    lastVisitAt: timestamp("last_visit_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("clients_salon_phone_unique").on(table.salonId, table.phoneE164),
    uniqueIndex("clients_salon_number_unique").on(table.salonId, table.clientNumber),
    uniqueIndex("clients_salon_referral_code_unique").on(table.salonId, table.referralCode),
    index("clients_salon_status_created_idx").on(table.salonId, table.status, table.createdAt),
    index("clients_referred_by_idx").on(table.referredByClientId),
  ]
);
