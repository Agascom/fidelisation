import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { type BenefitType } from "@fideli/shared";
import { benefitTypeEnum } from "./referrals";
import { salons } from "./salons";
import { clients } from "./clients";
import { visits } from "./visits";
import { memberships } from "./memberships";

export const REWARD_SOURCE_TYPES = ["LOYALTY", "REFERRAL_TIER", "REFERRAL_WELCOME"] as const;
export type RewardSourceType = (typeof REWARD_SOURCE_TYPES)[number];

export const REWARD_STATUSES = ["AVAILABLE", "USED", "EXPIRED", "CANCELLED"] as const;
export type RewardStatus = (typeof REWARD_STATUSES)[number];

export const rewardSourceTypeEnum = pgEnum("reward_source_type", REWARD_SOURCE_TYPES);
export const rewardStatusEnum = pgEnum("reward_status", REWARD_STATUSES);

export const rewards = pgTable(
  "rewards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    sourceType: rewardSourceTypeEnum("source_type").$type<RewardSourceType>().notNull(),
    sourceId: text("source_id"),
    label: text("label").notNull(),
    benefitType: benefitTypeEnum("benefit_type").$type<BenefitType>().notNull(),
    benefitValue: integer("benefit_value").notNull(),
    serviceScope: text("service_scope").notNull().default("ALL"),
    serviceIdsJson: jsonb("service_ids_json").$type<string[] | null>(),
    status: rewardStatusEnum("status").$type<RewardStatus>().notNull().default("AVAILABLE"),
    remainingUses: integer("remaining_uses").notNull().default(1),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("rewards_source_unique").on(table.salonId, table.clientId, table.sourceType, table.sourceId),
    index("rewards_client_status_idx").on(table.salonId, table.clientId, table.status),
    check("rewards_benefit_value_positive", sql`${table.benefitValue} > 0`),
    check("rewards_remaining_uses_non_negative", sql`${table.remainingUses} >= 0`),
  ]
);

export const redemptions = pgTable(
  "redemptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    rewardId: uuid("reward_id")
      .notNull()
      .references(() => rewards.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    visitId: uuid("visit_id").references(() => visits.id, { onDelete: "restrict" }),
    redeemedByMembershipId: uuid("redeemed_by_membership_id").references(() => memberships.id, {
      onDelete: "restrict",
    }),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }).notNull().defaultNow(),
    amountBeforeXaf: integer("amount_before_xaf").notNull(),
    discountXaf: integer("discount_xaf").notNull(),
    amountAfterXaf: integer("amount_after_xaf").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("redemptions_salon_idempotency_unique").on(table.salonId, table.idempotencyKey),
    index("redemptions_reward_idx").on(table.salonId, table.rewardId),
    check("redemptions_discount_non_negative", sql`${table.discountXaf} >= 0`),
    check("redemptions_amount_after_non_negative", sql`${table.amountAfterXaf} >= 0`),
  ]
);
