import { z } from "zod";
import { isValidE164 } from "../domain/phone";

export const uuidSchema = z.uuid({ error: "Identifiant invalide (UUID attendu)." });

export const e164Schema = z
  .string({ error: "Le numéro de téléphone est requis." })
  .refine((value) => isValidE164(value), { error: "Numéro de téléphone invalide (format E.164 attendu, ex. +241...)." });

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const idParamsSchema = z.object({
  salonId: uuidSchema,
});
