import { z } from "zod";
import { MEMBERSHIP_ROLES } from "../constants";
import { passwordSchema } from "./auth.schema";

export const membershipRoleSchema = z.enum(MEMBERSHIP_ROLES);

export const createSalonSchema = z
  .object({
    name: z.string({ error: "Le nom du salon est requis." }).trim().min(2).max(120),
    slug: z
      .string({ error: "Le slug est requis." })
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: "Slug invalide (minuscules, chiffres et tirets uniquement)." })
      .min(3)
      .max(80),
    phone: z.string().trim().optional(),
    address: z.string().trim().max(255).optional(),
    manager: z
      .object({
        fullName: z.string().trim().min(2).max(120),
        email: z.email({ error: "Email du gérant invalide." }),
        phone: z.string().trim().optional(),
        password: passwordSchema,
      })
      .strict()
      .optional(),
    subscriptionPlanCode: z.string().trim().min(2).max(40).default("TRIAL"),
    trialDays: z.number().int().min(0).max(365).default(14),
  })
  .strict();

export const updateSalonSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().nullable().optional(),
    address: z.string().trim().max(255).nullable().optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
    settings: z
      .object({
        minVisitIntervalMinutes: z.number().int().min(1).max(10080).optional(),
        dailyMessageCap: z.number().int().min(1).max(5000).optional(),
        minSendDelaySeconds: z.number().int().min(1).max(3600).optional(),
        maxSendDelaySeconds: z.number().int().min(1).max(7200).optional(),
        referralWelcomeEnabled: z.boolean().optional(),
        referralWelcomeBenefitValue: z.number().int().min(1).max(1000000).optional(),
        referralWelcomeBenefitType: z.enum(["PERCENT", "AMOUNT", "FREE_SERVICE"]).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const createMembershipSchema = z
  .object({
    fullName: z.string({ error: "Le nom complet est requis." }).trim().min(2).max(120),
    email: z.email({ error: "Email invalide." }),
    phone: z.string().trim().optional(),
    password: passwordSchema,
    role: membershipRoleSchema.default("EMPLOYEE"),
  })
  .strict();

export const updateMembershipSchema = z
  .object({
    role: membershipRoleSchema.optional(),
    status: z.enum(["ACTIVE", "SUSPENDED", "REVOKED"]).optional(),
  })
  .strict();

export type CreateSalonInput = z.infer<typeof createSalonSchema>;
export type UpdateSalonInput = z.infer<typeof updateSalonSchema>;
export type CreateMembershipInput = z.infer<typeof createMembershipSchema>;
export type UpdateMembershipInput = z.infer<typeof updateMembershipSchema>;
