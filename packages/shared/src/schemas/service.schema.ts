import { z } from "zod";

export const createServiceSchema = z
  .object({
    name: z.string({ error: "Le nom de la prestation est requis." }).trim().min(2).max(120),
    priceXaf: z.number().int().min(0).max(10_000_000),
    durationMinutes: z.number().int().min(5).max(1_440).optional(),
    isHaircut: z.boolean().default(false),
  })
  .strict();

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    priceXaf: z.number().int().min(0).max(10_000_000).optional(),
    durationMinutes: z.number().int().min(5).max(1_440).nullable().optional(),
    isHaircut: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const serviceListQuerySchema = z
  .object({
    includeInactive: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  })
  .strict();

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
