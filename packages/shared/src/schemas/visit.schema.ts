import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const VISIT_SOURCES = ["MANUAL", "QR_SCAN"] as const;
export type VisitSource = (typeof VISIT_SOURCES)[number];

export const createVisitSchema = z
  .object({
    clientId: uuidSchema,
    programId: uuidSchema.optional(),
    cardId: uuidSchema.optional(),
    passId: uuidSchema.optional(),
    serviceId: uuidSchema.optional(),
    visitedAt: z
      .string()
      .datetime({ offset: true })
      .transform((value) => new Date(value))
      .refine((date) => !Number.isNaN(date.getTime()), { error: "Date de visite invalide." })
      .optional(),
    amountXaf: z.number().int().min(0).max(10_000_000).optional(),
    isPaid: z.boolean().default(true),
    idempotencyKey: z
      .string({ error: "La clé d'idempotence est requise." })
      .trim()
      .min(8)
      .max(128)
      .regex(/^[A-Za-z0-9._:-]+$/, {
        error: "Clé d'idempotence invalide (caractères alphanumériques, '.', '_', ':' ou '-').",
      }),
    source: z.enum(VISIT_SOURCES).default("MANUAL"),
  })
  .strict();

export type CreateVisitInput = z.infer<typeof createVisitSchema>;

export const visitListQuerySchema = z
  .object({
    clientId: uuidSchema.optional(),
    status: z.enum(["VALIDATED", "CANCELLED"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type VisitListQuery = z.infer<typeof visitListQuerySchema>;

export const cancelVisitSchema = z
  .object({
    reason: z.string({ error: "Le motif d'annulation est requis." }).trim().min(3).max(300),
  })
  .strict();

export type CancelVisitInput = z.infer<typeof cancelVisitSchema>;
