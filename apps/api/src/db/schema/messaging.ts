import {
  boolean,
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
import { salons } from "./salons";
import { clients } from "./clients";
import { memberships } from "./memberships";

export const MESSAGE_CATEGORIES = ["SERVICE", "MARKETING"] as const;
export type MessageCategory = (typeof MESSAGE_CATEGORIES)[number];
export const messageCategoryEnum = pgEnum("message_category", MESSAGE_CATEGORIES);

export const CHANNEL_VALUES = ["WHATSAPP"] as const;
export const channelEnum = pgEnum("channel", CHANNEL_VALUES);

export const messageTemplates = pgTable(
  "message_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    category: messageCategoryEnum("category").$type<MessageCategory>().notNull(),
    channel: channelEnum("channel").notNull().default("WHATSAPP"),
    bodyFr: text("body_fr").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("message_templates_salon_code_unique").on(table.salonId, table.code)]
);

export const CAMPAIGN_STATUSES = ["DRAFT", "PREVIEW", "RUNNING", "PAUSED", "DONE", "CANCELLED"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const campaignStatusEnum = pgEnum("campaign_status", CAMPAIGN_STATUSES);

export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    templateId: uuid("template_id").references(() => messageTemplates.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    bodyFr: text("body_fr").notNull(),
    type: messageCategoryEnum("type").$type<MessageCategory>().notNull().default("MARKETING"),
    audienceFilterJson: jsonb("audience_filter_json").$type<Record<string, unknown> | null>(),
    status: campaignStatusEnum("status").$type<CampaignStatus>().notNull().default("DRAFT"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    createdByMembershipId: uuid("created_by_membership_id").references(() => memberships.id, {
      onDelete: "set null",
    }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("campaigns_salon_status_idx").on(table.salonId, table.status)]
);

export const OUTBOX_STATUSES = [
  "PENDING",
  "PROCESSING",
  "SENT",
  "FAILED",
  "CANCELLED",
  "SKIPPED_OPT_OUT",
] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];
export const outboxStatusEnum = pgEnum("outbox_status", OUTBOX_STATUSES);

export const outboxMessages = pgTable(
  "outbox_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "restrict" }),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "restrict" }),
    toPhoneE164: text("to_phone_e164").notNull(),
    channel: channelEnum("channel").notNull().default("WHATSAPP"),
    category: messageCategoryEnum("category").$type<MessageCategory>().notNull(),
    templateCode: text("template_code"),
    bodyText: text("body_text").notNull(),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown> | null>(),
    status: outboxStatusEnum("status").$type<OutboxStatus>().notNull().default("PENDING"),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    providerMessageId: text("provider_message_id"),
    dedupeKey: text("dedupe_key"),
    lastError: text("last_error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lockedByWorkerId: text("locked_by_worker_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("outbox_salon_dedupe_unique").on(table.salonId, table.dedupeKey),
    index("outbox_status_next_attempt_idx").on(table.status, table.nextAttemptAt),
    index("outbox_salon_created_idx").on(table.salonId, table.createdAt),
  ]
);

export const consents = pgTable(
  "consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    channel: channelEnum("channel").notNull().default("WHATSAPP"),
    serviceOptIn: boolean("service_opt_in").notNull().default(true),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
    serviceOptInAt: timestamp("service_opt_in_at", { withTimezone: true }).defaultNow(),
    marketingOptInAt: timestamp("marketing_opt_in_at", { withTimezone: true }),
    optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
    source: text("source").notNull().default("STAFF"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("consents_salon_client_channel_unique").on(table.salonId, table.clientId, table.channel),
  ]
);
