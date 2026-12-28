import { z } from "zod";
import { LOYALTY_PROGRAM_TYPES } from "../constants";
import { uuidSchema } from "./common.schema";

export interface ProgramRuleFields {
  type: (typeof LOYALTY_PROGRAM_TYPES)[number];
  stampsTarget?: number | null;
  pointsPerVisit?: number | null;
  pointsPerXafThreshold?: number | null;
  rewardPointsThreshold?: number | null;
}

export function validateProgramRules(
  program: ProgramRuleFields,
  ctx: z.RefinementCtx
): void {
  if (program.type === "STAMPS") {
    if (!program.stampsTarget || program.stampsTarget < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["stampsTarget"],
        message: "Un programme à tampons exige un objectif d'au moins 2 passages.",
      });
    }
    if (program.pointsPerXafThreshold != null || program.rewardPointsThreshold != null) {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "Les seuils de points ne s'appliquent qu'à un programme à points.",
      });
    }
    return;
  }

  if (program.stampsTarget != null) {
    ctx.addIssue({
      code: "custom",
      path: ["stampsTarget"],
      message: "L'objectif de tampons ne s'applique qu'à un programme à tampons.",
    });
  }
  if (program.rewardPointsThreshold == null) {
    ctx.addIssue({
      code: "custom",
      path: ["rewardPointsThreshold"],
      message: "Un programme à points exige un seuil de récompense.",
    });
  }
  const earnsPoints = (program.pointsPerVisit ?? 0) > 0 || program.pointsPerXafThreshold != null;
  if (!earnsPoints) {
    ctx.addIssue({
      code: "custom",
      path: ["pointsPerVisit"],
      message:
        "Un programme à points exige au moins des points par visite ou un seuil FCFA pour gagner des points.",
    });
  }
}

export const createProgramSchema = z
  .object({
    name: z.string({ error: "Le nom du programme est requis." }).trim().min(2).max(120),
    type: z.enum(LOYALTY_PROGRAM_TYPES),
    isActive: z.boolean().default(true),
    stampsTarget: z.number().int().min(2).max(100).optional(),
    pointsPerVisit: z.number().int().min(0).max(10_000).default(0),
    pointsPerXafThreshold: z.number().int().min(1).max(1_000_000).optional(),
    rewardPointsThreshold: z.number().int().min(1).max(1_000_000).optional(),
    rewardLabel: z.string({ error: "Le libellé de la récompense est requis." }).trim().min(2).max(160),
    minVisitIntervalMinutes: z.number().int().min(0).max(10_080).default(120),
  })
  .strict()
  .superRefine(validateProgramRules);

export const updateProgramSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    type: z.enum(LOYALTY_PROGRAM_TYPES).optional(),
    isActive: z.boolean().optional(),
    stampsTarget: z.number().int().min(2).max(100).nullable().optional(),
    pointsPerVisit: z.number().int().min(0).max(10_000).optional(),
    pointsPerXafThreshold: z.number().int().min(1).max(1_000_000).nullable().optional(),
    rewardPointsThreshold: z.number().int().min(1).max(1_000_000).nullable().optional(),
    rewardLabel: z.string().trim().min(2).max(160).optional(),
    minVisitIntervalMinutes: z.number().int().min(0).max(10_080).optional(),
  })
  .strict();

export type CreateProgramInput = z.infer<typeof createProgramSchema>;
export type UpdateProgramInput = z.infer<typeof updateProgramSchema>;

export const createCardSchema = z
  .object({
    programId: uuidSchema,
  })
  .strict();

export type CreateCardInput = z.infer<typeof createCardSchema>;

export const cardTokenLookupSchema = z
  .object({
    token: z
      .string({ error: "Le jeton de carte est requis." })
      .trim()
      .min(32, { error: "Jeton de carte invalide." })
      .max(200),
  })
  .strict();

export type CardTokenLookupInput = z.infer<typeof cardTokenLookupSchema>;

export const updateCardConsentsSchema = z
  .object({
    serviceOptIn: z.boolean().optional(),
    marketingOptIn: z.boolean().optional(),
  })
  .strict()
  .refine((input) => input.serviceOptIn !== undefined || input.marketingOptIn !== undefined, {
    error: "Au moins une préférence de consentement doit être fournie.",
  });

export type UpdateCardConsentsInput = z.infer<typeof updateCardConsentsSchema>;
