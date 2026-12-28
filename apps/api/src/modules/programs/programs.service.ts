import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  AppError,
  createProgramSchema,
  type CreateProgramInput,
  type UpdateProgramInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { loyaltyCards, loyaltyPrograms } from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class ProgramsService {
  public constructor(private readonly db: AppDatabase) {}

  public async list(salonId: string) {
    const rows = await this.db
      .select({
        program: loyaltyPrograms,
        cardsCount: sql<number>`count(${loyaltyCards.id})::int`,
      })
      .from(loyaltyPrograms)
      .leftJoin(loyaltyCards, eq(loyaltyCards.programId, loyaltyPrograms.id))
      .where(eq(loyaltyPrograms.salonId, salonId))
      .groupBy(loyaltyPrograms.id)
      .orderBy(desc(loyaltyPrograms.createdAt));

    return rows.map(({ program, cardsCount }) => ({ ...program, cardsCount }));
  }

  public async getByIdInSalon(salonId: string, programId: string) {
    const rows = await this.db
      .select()
      .from(loyaltyPrograms)
      .where(and(eq(loyaltyPrograms.id, programId), eq(loyaltyPrograms.salonId, salonId)))
      .limit(1);
    const program = rows[0];
    if (!program) {
      throw AppError.notFound("PROGRAM_NOT_FOUND", "Programme de fidélité introuvable dans ce salon.");
    }
    return program;
  }

  public async create(salonId: string, input: CreateProgramInput, actorUserId: string) {
    const program = await this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(loyaltyPrograms)
        .values({
          salonId,
          name: input.name,
          type: input.type,
          isActive: input.isActive,
          stampsTarget: input.stampsTarget ?? null,
          pointsPerVisit: input.pointsPerVisit,
          pointsPerXafThreshold: input.pointsPerXafThreshold ?? null,
          rewardPointsThreshold: input.rewardPointsThreshold ?? null,
          rewardLabel: input.rewardLabel,
          minVisitIntervalMinutes: input.minVisitIntervalMinutes,
        })
        .returning();
      const created = inserted[0];
      if (!created) {
        throw AppError.internal("PROGRAM_CREATE_FAILED", "Impossible de créer le programme.");
      }
      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "LOYALTY_PROGRAM_CREATED",
        entityType: "loyalty_program",
        entityId: created.id,
        metadata: { type: created.type, isActive: created.isActive },
      });
      return created;
    });
    return program;
  }

  public async update(
    salonId: string,
    programId: string,
    input: UpdateProgramInput,
    actorUserId: string
  ) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(loyaltyPrograms)
        .where(and(eq(loyaltyPrograms.id, programId), eq(loyaltyPrograms.salonId, salonId)))
        .limit(1)
        .for("update");
      const existing = rows[0];
      if (!existing) {
        throw AppError.notFound("PROGRAM_NOT_FOUND", "Programme de fidélité introuvable dans ce salon.");
      }

      const merged = {
        name: input.name ?? existing.name,
        type: input.type ?? existing.type,
        isActive: input.isActive ?? existing.isActive,
        stampsTarget: input.stampsTarget !== undefined ? input.stampsTarget ?? undefined : existing.stampsTarget ?? undefined,
        pointsPerVisit: input.pointsPerVisit ?? existing.pointsPerVisit,
        pointsPerXafThreshold:
          input.pointsPerXafThreshold !== undefined
            ? input.pointsPerXafThreshold ?? undefined
            : existing.pointsPerXafThreshold ?? undefined,
        rewardPointsThreshold:
          input.rewardPointsThreshold !== undefined
            ? input.rewardPointsThreshold ?? undefined
            : existing.rewardPointsThreshold ?? undefined,
        rewardLabel: input.rewardLabel ?? existing.rewardLabel,
        minVisitIntervalMinutes: input.minVisitIntervalMinutes ?? existing.minVisitIntervalMinutes,
      };

      const validated = createProgramSchema.safeParse(merged);
      if (!validated.success) {
        throw AppError.badRequest(
          "VALIDATION_ERROR",
          "Configuration du programme invalide.",
          validated.error.issues.map((issue) => ({
            path: issue.path.map(String).join("."),
            message: issue.message,
          }))
        );
      }

      const updatedRows = await tx
        .update(loyaltyPrograms)
        .set({
          name: validated.data.name,
          type: validated.data.type,
          isActive: validated.data.isActive,
          stampsTarget: validated.data.stampsTarget ?? null,
          pointsPerVisit: validated.data.pointsPerVisit,
          pointsPerXafThreshold: validated.data.pointsPerXafThreshold ?? null,
          rewardPointsThreshold: validated.data.rewardPointsThreshold ?? null,
          rewardLabel: validated.data.rewardLabel,
          minVisitIntervalMinutes: validated.data.minVisitIntervalMinutes,
          updatedAt: new Date(),
        })
        .where(and(eq(loyaltyPrograms.id, programId), eq(loyaltyPrograms.salonId, salonId)))
        .returning();

      const updated = updatedRows[0];
      if (!updated) {
        throw AppError.internal("PROGRAM_UPDATE_FAILED", "Impossible de modifier le programme.");
      }

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "LOYALTY_PROGRAM_UPDATED",
        entityType: "loyalty_program",
        entityId: programId,
        metadata: { isActive: updated.isActive, type: updated.type },
      });
      return updated;
    });
  }

  public async findDefaultActiveProgram(salonId: string) {
    const rows = await this.db
      .select()
      .from(loyaltyPrograms)
      .where(and(eq(loyaltyPrograms.salonId, salonId), eq(loyaltyPrograms.isActive, true)))
      .orderBy(asc(loyaltyPrograms.createdAt))
      .limit(1);
    return rows[0] ?? null;
  }
}
