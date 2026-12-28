import { and, desc, eq } from "drizzle-orm";
import {
  AppError,
  type RedeemRewardInput,
  type RedemptionDto,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { redemptions, rewards, visits } from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class RedemptionsService {
  public constructor(private readonly db: AppDatabase) {}

  /** Récompenses disponibles d'un client (non utilisées, non expirées). */
  public async listAvailableRewards(salonId: string, clientId: string) {
    const rows = await this.db
      .select()
      .from(rewards)
      .where(
        and(
          eq(rewards.salonId, salonId),
          eq(rewards.clientId, clientId),
          eq(rewards.status, "AVAILABLE")
        )
      )
      .orderBy(desc(rewards.createdAt));
    return rows;
  }

  /**
   * Utilise une récompense sur une visite.
   * Transactionnelle et idempotente : une même clé dans un même salon ne débite jamais deux fois.
   * Pas de cumul : une récompense à usage unique passe en USED après la première utilisation.
   */
  public async redeem(
    salonId: string,
    input: RedeemRewardInput,
    actorUserId: string,
    membershipId: string | null
  ): Promise<RedemptionDto> {
    return this.db.transaction(async (tx) => {
      // 1. Idempotence : même clé = même remise, pas de double débit
      const existing = await tx
        .select()
        .from(redemptions)
        .where(and(eq(redemptions.salonId, salonId), eq(redemptions.idempotencyKey, input.idempotencyKey)))
        .limit(1);
      const replayed = existing[0];
      if (replayed) {
        return {
          id: replayed.id,
          rewardId: replayed.rewardId,
          clientId: replayed.clientId,
          visitId: replayed.visitId ?? null,
          redeemedByMembershipId: replayed.redeemedByMembershipId ?? null,
          redeemedAt: replayed.redeemedAt.toISOString(),
          amountBeforeXaf: Number(replayed.amountBeforeXaf),
          discountXaf: Number(replayed.discountXaf),
          amountAfterXaf: Number(replayed.amountAfterXaf),
        };
      }

      // 2. La récompense appartient au salon et est disponible (pas de filtre clientId ici
      //    pour ne pas révéler si elle appartient à un autre client : 404 uniforme)
      const rewardRows = await tx
        .select()
        .from(rewards)
        .where(and(eq(rewards.id, input.rewardId), eq(rewards.salonId, salonId)))
        .limit(1);
      const reward = rewardRows[0];
      if (!reward) {
        throw AppError.notFound("REWARD_NOT_FOUND", "Récompense introuvable dans ce salon.");
      }
      if (reward.status !== "AVAILABLE") {
        throw AppError.conflict("REWARD_NOT_AVAILABLE", "Cette récompense n'est plus disponible.");
      }
      if (reward.expiresAt && new Date(reward.expiresAt) < new Date()) {
        throw AppError.conflict("REWARD_EXPIRED", "Cette récompense a expiré.");
      }
      if (reward.remainingUses <= 0) {
        throw AppError.conflict("REWARD_NO_USES_LEFT", "Cette récompense n'a plus d'utilisations disponibles.");
      }

      // 3. Si une visite est fournie, elle doit appartenir au salon et au propriétaire de la récompense
      let visitId: string | null = null;
      if (input.visitId) {
        const visitRows = await tx
          .select({ id: visits.id, clientId: visits.clientId, amountXaf: visits.amountXaf })
          .from(visits)
          .where(and(eq(visits.id, input.visitId), eq(visits.salonId, salonId)))
          .limit(1);
        const visit = visitRows[0];
        if (!visit) {
          throw AppError.notFound("VISIT_NOT_FOUND", "Visite introuvable dans ce salon.");
        }
        if (visit.clientId !== reward.clientId) {
          throw AppError.badRequest(
            "REWARD_VISIT_CLIENT_MISMATCH",
            "La visite ne concerne pas le propriétaire de la récompense."
          );
        }
        visitId = visit.id;
      }

      // 4. Calcul de la remise (une seule récompense par appel : pas de cumul)
      const amountBeforeXaf = input.amountBeforeXaf;
      let discountXaf = 0;
      if (reward.benefitType === "PERCENT") {
        discountXaf = Math.floor((amountBeforeXaf * Number(reward.benefitValue)) / 100);
      } else if (reward.benefitType === "AMOUNT") {
        discountXaf = Math.min(Number(reward.benefitValue), amountBeforeXaf);
      } else if (reward.benefitType === "FREE_SERVICE") {
        discountXaf = amountBeforeXaf; // prestation offerte = remise du montant total
      }
      const amountAfterXaf = Math.max(0, amountBeforeXaf - discountXaf);

      // 5. Écriture de la remise + mise à jour de la récompense (usage unique)
      const now = new Date();
      const inserted = await tx
        .insert(redemptions)
        .values({
          salonId,
          rewardId: input.rewardId,
          clientId: reward.clientId,
          visitId: visitId ?? null,
          redeemedByMembershipId: membershipId,
          redeemedAt: now,
          amountBeforeXaf,
          discountXaf,
          amountAfterXaf,
          idempotencyKey: input.idempotencyKey,
        })
        .returning();
      const redemption = inserted[0];
      if (!redemption) {
        throw AppError.internal("REDEMPTION_CREATE_FAILED", "Impossible d'enregistrer la remise.");
      }

      const updatedRewardRows = await tx
        .update(rewards)
        .set({
          status: "USED",
          remainingUses: Number(reward.remainingUses) - 1,
          updatedAt: now,
        })
        .where(eq(rewards.id, input.rewardId))
        .returning();
      const updatedReward = updatedRewardRows[0];
      if (!updatedReward) {
        throw AppError.internal("REWARD_UPDATE_FAILED", "Impossible de marquer la récompense comme utilisée.");
      }

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "REWARD_REDEEMED",
        entityType: "reward",
        entityId: input.rewardId,
        metadata: {
          clientId: reward.clientId,
          visitId,
          discountXaf,
          amountAfterXaf,
          idempotencyKey: input.idempotencyKey,
        },
      });

      return {
        id: redemption.id,
        rewardId: redemption.rewardId,
        clientId: redemption.clientId,
        visitId: redemption.visitId ?? null,
        redeemedByMembershipId: redemption.redeemedByMembershipId ?? null,
        redeemedAt: redemption.redeemedAt.toISOString(),
        amountBeforeXaf: Number(redemption.amountBeforeXaf),
        discountXaf: Number(redemption.discountXaf),
        amountAfterXaf: Number(redemption.amountAfterXaf),
      };
    });
  }
}
