import {
  boolean,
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
import { BENEFIT_TYPES, type BenefitType } from "@fideli/shared";
import { salons } from "./salons";
import { clients } from "./clients";
import { visits } from "./visits";

export const REFERRAL_STATUSES = ["PENDING", "QUALIFIED", "REJECTED"] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export const referralStatusEnum = pgEnum("referral_status", REFERRAL_STATUSES);
export const benefitTypeEnum = pgEnum("benefit_type", BENEFIT_TYPES);

export const referralTiers = pgTable(
  "referral_tiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    validatedReferralsRequired: integer("validated_referrals_required").notNull(),
    benefitType: benefitTypeEnum("benefit_type").$type<BenefitType>().notNull(),
    benefitValue: integer("benefit_value").notNull(),
    serviceScope: text("service_scope").notNull().default("HAIRCUTS"),
    serviceIdsJson: jsonb("service_ids_json").$type<string[] | null>(),
    maxUsesPerReward: integer("max_uses_per_reward").notNull().default(1),
    validityDays: integer("validity_days").default(30).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("referral_tiers_salon_threshold_unique").on(
      table.salonId,
      table.validatedReferralsRequired
    ),
    index("referral_tiers_salon_active_idx").on(table.salonId, table.isActive, table.sortOrder),
    check("referral_tiers_threshold_positive", sql`${table.validatedReferralsRequired} > 0`),
    check("referral_tiers_benefit_positive", sql`${table.benefitValue} > 0`),
  ]
);

export const referrals = pgTable(
  "referrals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    referrerClientId: uuid("referrer_client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    referredClientId: uuid("referred_client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    status: referralStatusEnum("status").$type<ReferralStatus>().notNull().default("PENDING"),
    qualifiedVisitId: uuid("qualified_visit_id").references(() => visits.id, { onDelete: "restrict" }),
    qualifiedAt: timestamp("qualified_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("referrals_referred_unique").on(table.salonId, table.referredClientId),
    index("referrals_referrer_status_idx").on(table.salonId, table.referrerClientId, table.status),
    check(
      "referrals_no_self_referral",
      sql`${table.referrerClientId} <> ${table.referredClientId}`
    ),
  ]
);
