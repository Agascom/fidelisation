import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const SUBSCRIPTION_STATUSES = ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const createSubscriptionSchema = z
  .object({
    salonId: uuidSchema,
    planCode: z.string({ error: "Le code de plan est requis." }).trim().min(1).max(50),
    status: z.enum(SUBSCRIPTION_STATUSES).default("TRIAL"),
    periodStart: z
      .string()
      .datetime({ offset: true })
      .optional()
      .transform((value) => (value ? new Date(value) : null))
      .refine((date) => date === null || !Number.isNaN(date.getTime()), {
        error: "Date de début invalide.",
      }),
    periodEnd: z
      .string()
      .datetime({ offset: true })
      .optional()
      .transform((value) => (value ? new Date(value) : null))
      .refine((date) => date === null || !Number.isNaN(date.getTime()), {
        error: "Date de fin invalide.",
      }),
    amountXaf: z.number().int().min(0).max(10_000_000).default(0),
    paymentMethodManual: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const updateSubscriptionSchema = z
  .object({
    planCode: z.string().trim().min(1).max(50).optional(),
    status: z.enum(SUBSCRIPTION_STATUSES).optional(),
    periodStart: z
      .string()
      .datetime({ offset: true })
      .optional()
      .transform((value) => (value ? new Date(value) : null))
      .refine((date) => date === null || !Number.isNaN(date.getTime()), {
        error: "Date de début invalide.",
      }),
    periodEnd: z
      .string()
      .datetime({ offset: true })
      .optional()
      .transform((value) => (value ? new Date(value) : null))
      .refine((date) => date === null || !Number.isNaN(date.getTime()), {
        error: "Date de fin invalide.",
      }),
    amountXaf: z.number().int().min(0).max(10_000_000).optional(),
    paymentMethodManual: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;
export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionSchema>;
