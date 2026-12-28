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
import { salons } from "./salons";

export const WA_PROVIDER_VALUES = ["BAILEYS"] as const;
export const waProviderEnum = pgEnum("wa_provider", WA_PROVIDER_VALUES);

export const WA_SESSION_STATUSES = [
  "DISCONNECTED",
  "QR_PENDING",
  "PAIRING_PENDING",
  "CONNECTING",
  "CONNECTED",
  "ERROR",
  "BANNED_OR_RESTRICTED",
] as const;
export type WaSessionStatus = (typeof WA_SESSION_STATUSES)[number];

export const waSessionStatusEnum = pgEnum("wa_session_status", WA_SESSION_STATUSES);

export const waSessions = pgTable(
  "wa_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "cascade" }),
    provider: waProviderEnum("provider").notNull().default("BAILEYS"),
    phoneE164: text("phone_e164"),
    status: waSessionStatusEnum("status").$type<WaSessionStatus>().notNull().default("DISCONNECTED"),
    lastQr: text("last_qr"),
    lastQrAt: timestamp("last_qr_at", { withTimezone: true }),
    pairingCode: text("pairing_code"),
    lastConnectedAt: timestamp("last_connected_at", { withTimezone: true }),
    lastDisconnectedAt: timestamp("last_disconnected_at", { withTimezone: true }),
    reconnectAttempts: integer("reconnect_attempts").notNull().default(0),
    dailySentCount: integer("daily_sent_count").notNull().default(0),
    dailySentDate: text("daily_sent_date"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    lastError: text("last_error"),
    workerInstanceId: text("worker_instance_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("wa_sessions_salon_unique").on(table.salonId),
    index("wa_sessions_status_idx").on(table.status),
  ]
);

export const waAuthKeys = pgTable(
  "wa_auth_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "cascade" }),
    keyType: text("key_type").notNull(),
    keyId: text("key_id").notNull(),
    payloadEncrypted: text("payload_encrypted").notNull(),
    payloadNonce: text("payload_nonce").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("wa_auth_keys_salon_type_id_unique").on(table.salonId, table.keyType, table.keyId),
  ]
);
