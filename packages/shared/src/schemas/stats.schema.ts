import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const statsPeriodSchema = z
  .object({
    salonId: uuidSchema.optional(),
    dateDebut: z
      .string()
      .datetime({ offset: true })
      .optional()
      .transform((value) => (value ? new Date(value) : null)),
    dateFin: z
      .string()
      .datetime({ offset: true })
      .optional()
      .transform((value) => (value ? new Date(value) : null)),
  })
  .strict();

export type StatsPeriodQuery = z.infer<typeof statsPeriodSchema>;
