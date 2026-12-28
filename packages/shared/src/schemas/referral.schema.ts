import { z } from "zod";
import { BENEFIT_TYPES, type BenefitType } from "../constants";
import { uuidSchema } from "./common.schema";

export const createReferralTierSchema = z
  .object({
    validatedReferralsRequired: z
      .number({ error: "Le nombre de filleuls requis est obligatoire." })
      .int()
      .min(1)
      .max(100),
    benefitType: z.enum(BENEFIT_TYPES),
    benefitValue: z.number({ error: "La valeur de l'avantage est requise." }).int().min(1).max(1_000_000),
    serviceScope: z.string().trim().min(1).max(32).default("ALL"),
    serviceIdsJson: z.array(uuidSchema).optional(),
    maxUsesPerReward: z.number().int().min(1).max(100).default(1),
    validityDays: z.number().int().min(1).max(365).default(30),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const updateReferralTierSchema = z
  .object({
    validatedReferralsRequired: z.number().int().min(1).max(100).optional(),
    benefitType: z.enum(BENEFIT_TYPES).optional(),
    benefitValue: z.number().int().min(1).max(1_000_000).optional(),
    serviceScope: z.string().trim().min(1).max(32).optional(),
    serviceIdsJson: z.array(uuidSchema).optional(),
    maxUsesPerReward: z.number().int().min(1).max(100).optional(),
    validityDays: z.number().int().min(1).max(365).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .strict();

export type CreateReferralTierInput = z.infer<typeof createReferralTierSchema>;
export type UpdateReferralTierInput = z.infer<typeof updateReferralTierSchema>;

export const redeemRewardSchema = z
  .object({
    rewardId: uuidSchema,
    visitId: uuidSchema.optional(),
    amountBeforeXaf: z
      .number({ error: "Le montant avant réduction est requis." })
      .int()
      .min(0)
      .max(10_000_000),
    idempotencyKey: z
      .string({ error: "La clé d'idempotence est requise." })
      .trim()
      .min(8)
      .max(128)
      .regex(/^[A-Za-z0-9._:-]+$/, {
        error: "Clé d'idempotence invalide (caractères alphanumériques, '.', '_', ':' ou '-').",
      }),
  })
  .strict();

export type RedeemRewardInput = z.infer<typeof redeemRewardSchema>;

export const referralListQuerySchema = z
  .object({
    status: z.enum(["PENDING", "QUALIFIED", "REJECTED"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type ReferralListQuery = z.infer<typeof referralListQuerySchema>;

export interface ReferralTierDto {
  id: string;
  salonId: string;
  validatedReferralsRequired: number;
  benefitType: BenefitType;
  benefitValue: number;
  serviceScope: string;
  serviceIdsJson: string[] | null;
  maxUsesPerReward: number;
  validityDays: number;
  isActive: boolean;
  sortOrder: number;
}

export interface ReferralDto {
  id: string;
  referrerClientId: string;
  referredClientId: string;
  status: string;
  qualifiedVisitId: string | null;
  qualifiedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RewardDto {
  id: string;
  clientId: string;
  sourceType: string;
  sourceId: string | null;
  label: string;
  benefitType: BenefitType;
  benefitValue: number;
  serviceScope: string;
  serviceIdsJson: string[] | null;
  status: string;
  remainingUses: number;
  expiresAt: string | null;
  issuedAt: string;
}

export interface RedemptionDto {
  id: string;
  rewardId: string;
  clientId: string;
  visitId: string | null;
  redeemedByMembershipId: string | null;
  redeemedAt: string;
  amountBeforeXaf: number;
  discountXaf: number;
  amountAfterXaf: number;
}
