import { boolean, integer, pgEnum, pgTable, text, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";
import { SALON_STATUSES, type SalonStatus } from "@fideli/shared";

export const salonStatusEnum = pgEnum("salon_status", SALON_STATUSES);

export interface SalonSettings {
  minVisitIntervalMinutes: number;
  dailyMessageCap: number;
  minSendDelaySeconds: number;
  maxSendDelaySeconds: number;
  referralWelcomeEnabled: boolean;
  referralWelcomeBenefitType: "PERCENT" | "AMOUNT" | "FREE_SERVICE";
  referralWelcomeBenefitValue: number;
  relanceIntervalleJours: number;
  relanceActif: boolean;
  iaConfirmationActif: boolean;
}

export const DEFAULT_SALON_SETTINGS: SalonSettings = {
  minVisitIntervalMinutes: 120,
  dailyMessageCap: 30,
  minSendDelaySeconds: 25,
  maxSendDelaySeconds: 90,
  referralWelcomeEnabled: true,
  referralWelcomeBenefitType: "PERCENT",
  referralWelcomeBenefitValue: 10,
  relanceIntervalleJours: 14,
  relanceActif: true,
  iaConfirmationActif: false,
};

export const salons = pgTable("salons", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  phoneE164: text("phone_e164"),
  address: text("address"),
  timezone: text("timezone").notNull().default("Africa/Libreville"),
  status: salonStatusEnum("status").$type<SalonStatus>().notNull().default("ACTIVE"),
  settingsJson: jsonb("settings_json").$type<SalonSettings>().notNull().default(DEFAULT_SALON_SETTINGS),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
