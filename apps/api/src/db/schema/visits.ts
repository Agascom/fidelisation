import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { salons } from "./salons";
import { clients } from "./clients";
import { services } from "./services";
import { memberships } from "./memberships";
import { appointments } from "./appointments";
import { loyaltyCards, loyaltyPrograms } from "./loyalty";
import { clientPasses } from "./passes";

export const VISIT_STATUSES = ["VALIDATED", "CANCELLED"] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];

export const visitStatusEnum = pgEnum("visit_status", VISIT_STATUSES);

export const visits = pgTable(
  "visits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    programId: uuid("program_id").references(() => loyaltyPrograms.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "restrict" }),
    cardId: uuid("card_id").references(() => loyaltyCards.id, { onDelete: "restrict" }),
    passId: uuid("pass_id").references(() => clientPasses.id, { onDelete: "restrict" }),
    appointmentId: uuid("appointment_id").references(() => appointments.id, { onDelete: "restrict" }),
    performedByMembershipId: uuid("performed_by_membership_id").references(() => memberships.id, {
      onDelete: "restrict",
    }),
    visitedAt: timestamp("visited_at", { withTimezone: true }).notNull().defaultNow(),
    amountXaf: integer("amount_xaf"),
    isPaid: boolean("is_paid").notNull().default(true),
    status: visitStatusEnum("status").$type<VisitStatus>().notNull().default("VALIDATED"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    cancelledByMembershipId: uuid("cancelled_by_membership_id").references(() => memberships.id, {
      onDelete: "restrict",
    }),
    stampsAwarded: integer("stamps_awarded").notNull().default(0),
    pointsAwarded: integer("points_awarded").notNull().default(0),
    rewardEarned: boolean("reward_earned").notNull().default(false),
    idempotencyKey: text("idempotency_key").notNull(),
    source: text("source").notNull().default("MANUAL"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("visits_salon_idempotency_unique").on(table.salonId, table.idempotencyKey),
    index("visits_salon_client_visited_idx").on(table.salonId, table.clientId, table.visitedAt),
    index("visits_salon_status_visited_idx").on(table.salonId, table.status, table.visitedAt),
    index("visits_pass_idx").on(table.passId),
  ]
);
