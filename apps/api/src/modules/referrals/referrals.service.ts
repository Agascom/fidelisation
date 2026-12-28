import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import {
  AppError,
  type CreateReferralTierInput,
  type ReferralTierDto,
  type UpdateReferralTierInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import {
  clients,
  loyaltyCards,
  loyaltyPrograms,
  referralTiers,
  referrals,
} from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class ReferralsService {
  public constructor(private readonly db: AppDatabase) {}

  /** Liste des parrainages du salon (filtre optionnel par statut). */
  public async list(salonId: string, query: { status?: string; page: number; limit: number }) {
    const { status, page, limit } = query;
    const offset = (page - 1) * limit;
    const conditions = [eq(referrals.salonId, salonId)];
    if (status) conditions.push(eq(referrals.status, status as "PENDING" | "QUALIFIED" | "REJECTED"));
    const whereClause = and(...conditions);

    const [rows, countRows] = await Promise.all([
      this.db
        .select({
          id: referrals.id,
          referrerClientId: referrals.referrerClientId,
          referredClientId: referrals.referredClientId,
          status: referrals.status,
          qualifiedVisitId: referrals.qualifiedVisitId,
          qualifiedAt: referrals.qualifiedAt,
          rejectionReason: referrals.rejectionReason,
          createdAt: referrals.createdAt,
          updatedAt: referrals.updatedAt,
          referrerFirstName: clients.firstName,
          referredFirstName: clients.firstName,
        })
        .from(referrals)
        .innerJoin(clients, eq(referrals.referrerClientId, clients.id))
        .innerJoin(clients, eq(referrals.referredClientId, clients.id))
        .where(whereClause)
        .orderBy(desc(referrals.createdAt))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(referrals)
        .where(whereClause),
    ]);

    return {
      data: rows,
      pagination: { page, limit, total: countRows[0]?.count ?? 0 },
    };
  }

  /** Nombre de filleuls qualifiés d'un client (compteur affiché sur sa carte de parrain). */
  public async countQualifiedReferrals(salonId: string, referrerClientId: string) {
    const rows = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(referrals)
      .where(
        and(
          eq(referrals.salonId, salonId),
          eq(referrals.referrerClientId, referrerClientId),
          eq(referrals.status, "QUALIFIED")
        )
      );
    return Number(rows[0]?.count ?? 0);
  }

  /** Prochain palier atteignable pour un parrain (affiché sur sa carte). */
  public async nextTier(salonId: string, referrerClientId: string) {
    const qualified = await this.countQualifiedReferrals(salonId, referrerClientId);
    const tiers = await this.db
      .select()
      .from(referralTiers)
      .where(
        and(
          eq(referralTiers.salonId, salonId),
          eq(referralTiers.isActive, true)
        )
      )
      .orderBy(asc(referralTiers.validatedReferralsRequired));

    const reached = tiers.filter((t) => t.validatedReferralsRequired <= qualified);
    const next = tiers.find((t) => t.validatedReferralsRequired > qualified);

    return {
      qualifiedReferrals: qualified,
      tiersCount: tiers.length,
      next: next ?? null,
      reachedLast: reached.length === tiers.length && tiers.length > 0,
    };
  }

  public async listTiers(salonId: string) {
    return this.db
      .select()
      .from(referralTiers)
      .where(and(eq(referralTiers.salonId, salonId), eq(referralTiers.isActive, true)))
      .orderBy(asc(referralTiers.sortOrder), asc(referralTiers.validatedReferralsRequired));
  }

  public async createTier(
    salonId: string,
    input: CreateReferralTierInput,
    actorUserId: string
  ): Promise<ReferralTierDto> {
    // Unicité du seuil par salon (vérifiée aussi par l'index unique en base)
    const existing = await this.db
      .select({ id: referralTiers.id })
      .from(referralTiers)
      .where(
        and(
          eq(referralTiers.salonId, salonId),
          eq(referralTiers.validatedReferralsRequired, input.validatedReferralsRequired)
        )
      )
      .limit(1);
    if (existing[0]) {
      throw AppError.conflict(
        "REFERRAL_TIER_THRESHOLD_EXISTS",
        "Un palier avec ce seuil existe déjà pour ce salon."
      );
    }

    const inserted = await this.db
      .insert(referralTiers)
      .values({
        salonId,
        validatedReferralsRequired: input.validatedReferralsRequired,
        benefitType: input.benefitType,
        benefitValue: input.benefitValue,
        serviceScope: input.serviceScope,
        serviceIdsJson: input.serviceIdsJson ?? null,
        maxUsesPerReward: input.maxUsesPerReward,
        validityDays: input.validityDays,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
      })
      .returning();
    const created = inserted[0];
    if (!created) {
      throw AppError.internal("REFERRAL_TIER_CREATE_FAILED", "Impossible de créer le palier.");
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "REFERRAL_TIER_CREATED",
      entityType: "referral_tier",
      entityId: created.id,
      metadata: { threshold: created.validatedReferralsRequired, benefitType: created.benefitType },
    });

    return created;
  }

  public async updateTier(
    salonId: string,
    tierId: string,
    input: UpdateReferralTierInput,
    actorUserId: string
  ): Promise<ReferralTierDto> {
    const rows = await this.db
      .select()
      .from(referralTiers)
      .where(and(eq(referralTiers.id, tierId), eq(referralTiers.salonId, salonId)))
      .limit(1)
      .for("update");
    const existing = rows[0];
    if (!existing) {
      throw AppError.notFound("REFERRAL_TIER_NOT_FOUND", "Palier introuvable dans ce salon.");
    }

    if (input.validatedReferralsRequired !== undefined && input.validatedReferralsRequired !== existing.validatedReferralsRequired) {
      const conflict = await this.db
        .select({ id: referralTiers.id })
        .from(referralTiers)
        .where(
          and(
            eq(referralTiers.salonId, salonId),
            eq(referralTiers.validatedReferralsRequired, input.validatedReferralsRequired),
            sql`${referralTiers.id} <> ${tierId}::uuid`
          )
        )
        .limit(1);
      if (conflict[0]) {
        throw AppError.conflict(
          "REFERRAL_TIER_THRESHOLD_EXISTS",
          "Un palier avec ce seuil existe déjà pour ce salon."
        );
      }
    }

    const updatedRows = await this.db
      .update(referralTiers)
      .set({
        ...(input.validatedReferralsRequired !== undefined
          ? { validatedReferralsRequired: input.validatedReferralsRequired }
          : {}),
        ...(input.benefitType !== undefined ? { benefitType: input.benefitType } : {}),
        ...(input.benefitValue !== undefined ? { benefitValue: input.benefitValue } : {}),
        ...(input.serviceScope !== undefined ? { serviceScope: input.serviceScope } : {}),
        ...(input.serviceIdsJson !== undefined
          ? { serviceIdsJson: input.serviceIdsJson }
          : {}),
        ...(input.maxUsesPerReward !== undefined ? { maxUsesPerReward: input.maxUsesPerReward } : {}),
        ...(input.validityDays !== undefined ? { validityDays: input.validityDays } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(referralTiers.id, tierId), eq(referralTiers.salonId, salonId)))
      .returning();
    const updated = updatedRows[0];
    if (!updated) {
      throw AppError.internal("REFERRAL_TIER_UPDATE_FAILED", "Impossible de modifier le palier.");
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "REFERRAL_TIER_UPDATED",
      entityType: "referral_tier",
      entityId: tierId,
      metadata: { isActive: updated.isActive, threshold: updated.validatedReferralsRequired },
    });

    return updated;
  }
}
