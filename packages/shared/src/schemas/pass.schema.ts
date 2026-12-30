import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const PASS_STATUSES = ["ACTIVE", "EXHAUSTED", "EXPIRED", "CANCELLED"] as const;
export type PassStatus = (typeof PASS_STATUSES)[number];

export const PASS_TRANSACTION_TYPES = [
  "PURCHASE",
  "CONSUME",
  "GIFT",
  "EXTEND",
  "CANCEL",
  "REFUND",
] as const;
export type PassTransactionType = (typeof PASS_TRANSACTION_TYPES)[number];

const isoDateField = (label: string) =>
  z
    .string({ error: `${label} invalide.` })
    .datetime({ offset: true, error: `${label} invalide (date ISO 8601 avec fuseau attendue).` })
    .transform((value) => new Date(value))
    .refine((date) => !Number.isNaN(date.getTime()), { error: `${label} invalide.` });

export const createPassPlanSchema = z
  .object({
    name: z.string({ error: "Le nom du forfait est requis." }).trim().min(2).max(120),
    description: z.string().trim().max(500).optional(),
    sessionLabel: z.string().trim().min(2).max(40).default("séance"),
    sessionCount: z
      .number({ error: "Le nombre de séances est requis." })
      .int()
      .min(1)
      .max(100),
    validityDays: z
      .number({ error: "La durée de validité est requise." })
      .int()
      .min(1)
      .max(730),
    priceXaf: z.number().int().min(0).max(10_000_000).default(0),
    serviceId: uuidSchema.optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

export type CreatePassPlanInput = z.infer<typeof createPassPlanSchema>;

export const updatePassPlanSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    sessionLabel: z.string().trim().min(2).max(40).optional(),
    sessionCount: z.number().int().min(1).max(100).optional(),
    validityDays: z.number().int().min(1).max(730).optional(),
    priceXaf: z.number().int().min(0).max(10_000_000).optional(),
    serviceId: uuidSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type UpdatePassPlanInput = z.infer<typeof updatePassPlanSchema>;

export const passPlanListQuerySchema = z
  .object({
    includeInactive: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  })
  .strict();

export type PassPlanListQuery = z.infer<typeof passPlanListQuerySchema>;

export const createClientPassSchema = z
  .object({
    planId: uuidSchema,
    purchasedAt: isoDateField("Date d'achat").optional(),
    expiresAt: isoDateField("Date d'expiration").optional(),
    priceXaf: z.number().int().min(0).max(10_000_000).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export type CreateClientPassInput = z.infer<typeof createClientPassSchema>;

export const clientPassListQuerySchema = z
  .object({
    status: z.enum(PASS_STATUSES).optional(),
  })
  .strict();

export type ClientPassListQuery = z.infer<typeof clientPassListQuerySchema>;

export const salonPassListQuerySchema = z
  .object({
    status: z.enum(PASS_STATUSES).optional(),
    clientId: uuidSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type SalonPassListQuery = z.infer<typeof salonPassListQuerySchema>;

export const consumePassSchema = z
  .object({
    sessions: z.number().int().min(1).max(50).default(1),
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export type ConsumePassInput = z.infer<typeof consumePassSchema>;

export const giftPassSchema = z
  .object({
    sessions: z.number().int().min(1).max(50).default(1),
    reason: z.string({ error: "Le motif du geste commercial est requis." }).trim().min(3).max(300),
  })
  .strict();

export type GiftPassInput = z.infer<typeof giftPassSchema>;

export const extendPassSchema = z
  .object({
    additionalDays: z.number().int().min(1).max(730).optional(),
    expiresAt: isoDateField("Nouvelle date d'expiration").optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .strict()
  .refine((input) => input.additionalDays !== undefined || input.expiresAt !== undefined, {
    error: "Indiquez un nombre de jours ou une nouvelle date d'expiration.",
  });

export type ExtendPassInput = z.infer<typeof extendPassSchema>;

export const cancelPassSchema = z
  .object({
    reason: z.string({ error: "Le motif d'annulation est requis." }).trim().min(3).max(300),
  })
  .strict();

export type CancelPassInput = z.infer<typeof cancelPassSchema>;

export const passReminderQuerySchema = z
  .object({
    days: z.coerce.number().int().min(1).max(60).default(7),
    lowThreshold: z.coerce.number().int().min(1).max(10).default(1),
  })
  .strict();

export type PassReminderQuery = z.infer<typeof passReminderQuerySchema>;
