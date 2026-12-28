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
import { LOYALTY_PROGRAM_TYPES, type LoyaltyProgramType } from "@fideli/shared";
import { salons } from "./salons";
import { clients } from "./clients";

export const loyaltyProgramTypeEnum = pgEnum("loyalty_program_type", LOYALTY_PROGRAM_TYPES);

export const loyaltyPrograms = pgTable(
  "loyalty_programs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    type: loyaltyProgramTypeEnum("type").$type<LoyaltyProgramType>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    stampsTarget: integer("stamps_target"),
    pointsPerVisit: integer("points_per_visit").default(0).notNull(),
    pointsPerXafThreshold: integer("points_per_xaf_threshold"),
    rewardPointsThreshold: integer("reward_points_threshold"),
    rewardLabel: text("reward_label").notNull(),
    minVisitIntervalMinutes: integer("min_visit_interval_minutes").default(120).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("loyalty_programs_salon_active_idx").on(table.salonId, table.isActive)]
);

export const loyaltyCards = pgTable(
  "loyalty_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    programId: uuid("program_id")
      .notNull()
      .references(() => loyaltyPrograms.id, { onDelete: "restrict" }),
    currentStamps: integer("current_stamps").notNull().default(0),
    currentPoints: integer("current_points").notNull().default(0),
    rewardsEarned: integer("rewards_earned").notNull().default(0),
    publicTokenHash: text("public_token_hash").notNull(),
    tokenRotatedAt: timestamp("token_rotated_at", { withTimezone: true }).notNull().defaultNow(),
    tokenRevokedAt: timestamp("token_revoked_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("loyalty_cards_client_program_unique").on(table.clientId, table.programId),
    uniqueIndex("loyalty_cards_token_hash_unique").on(table.publicTokenHash),
    index("loyalty_cards_salon_client_idx").on(table.salonId, table.clientId),
  ]
);
