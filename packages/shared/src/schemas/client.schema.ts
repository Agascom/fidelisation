import { z } from "zod";
import { normalizePhoneE164 } from "../domain/phone";

export const createClientSchema = z
  .object({
    firstName: z.string({ error: "Le prénom est requis." }).trim().min(1).max(80),
    lastName: z.string().trim().max(80).optional(),
    phone: z
      .string({ error: "Le numéro de téléphone est requis." })
      .transform((value, ctx) => {
        const normalized = normalizePhoneE164(value);
        if (!normalized) {
          ctx.addIssue({
            code: "custom",
            message: "Numéro de téléphone invalide. Utilisez un format gabonais valide (ex. 06 61 23 45 ou +241...).",
          });
          return z.NEVER;
        }
        return normalized;
      }),
    referralCodeUsed: z.string().trim().toUpperCase().max(32).optional(),
    consentService: z.boolean().default(true),
    consentMarketing: z.boolean().default(false),
  })
  .strict();

export const clientListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateClientInput = z.infer<typeof createClientSchema>;
