import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const iaConfirmationConfigSchema = z
  .object({
    salonId: uuidSchema,
    actif: z.boolean().default(false),
    heureEnvoi: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
      message: "Heure d'envoi invalide (HH:MM).",
    }),
    delaiAvantRdvHeures: z.number().int().min(1).max(168).default(24),
  })
  .strict();

export type IaConfirmationConfigInput = z.infer<typeof iaConfirmationConfigSchema>;

export const iaMessageSendSchema = z
  .object({
    salonId: uuidSchema,
    clientId: uuidSchema,
    appointmentId: uuidSchema.optional(),
    telephone: z
      .string({ error: "Le téléphone est requis." })
      .min(8, { error: "Numéro de téléphone invalide." }),
    message: z.string({ error: "Le message est requis." }).min(1).max(1000),
  })
  .strict();

export type IaMessageSendInput = z.infer<typeof iaMessageSendSchema>;

export const iaReponseClientSchema = z
  .object({
    conversationId: uuidSchema,
    reponse: z
      .string({ error: "La réponse est requise." })
      .min(1)
      .max(500),
  })
  .strict();

export type IaReponseClientInput = z.infer<typeof iaReponseClientSchema>;
