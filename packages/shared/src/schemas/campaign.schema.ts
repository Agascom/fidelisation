import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const createCampaignSchema = z
  .object({
    name: z.string({ error: "Le nom de la campagne est requis." }).trim().min(2).max(120),
    type: z.enum(["SERVICE", "MARKETING"]).default("MARKETING"),
    bodyFr: z.string({ error: "Le corps du message est requis." }).trim().min(1).max(1000),
    scheduledAt: z
      .string()
      .datetime({ offset: true })
      .optional()
      .transform((value) => (value ? new Date(value) : null))
      .refine((date) => date === null || !Number.isNaN(date.getTime()), {
        error: "Date de programmation invalide.",
      }),
  })
  .strict();

export const campaignListQuerySchema = z
  .object({
    status: z
      .enum(["DRAFT", "PREVIEW", "RUNNING", "PAUSED", "DONE", "CANCELLED"])
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
export type CampaignListQuery = z.infer<typeof campaignListQuerySchema>;
