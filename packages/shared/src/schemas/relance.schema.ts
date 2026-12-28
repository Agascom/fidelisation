import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const relanceConfigSchema = z
  .object({
    salonId: uuidSchema,
    intervalleJours: z.number().int().min(1).max(365).default(14),
    actif: z.boolean().default(true),
  })
  .strict();

export type RelanceConfigInput = z.infer<typeof relanceConfigSchema>;

export const clientRelancePreferencesSchema = z
  .object({
    clientId: uuidSchema,
    intervalleJoursOverride: z.number().int().min(1).max(365).optional(),
    actif: z.boolean().default(true),
  })
  .strict();

export type ClientRelancePreferencesInput = z.infer<typeof clientRelancePreferencesSchema>;
