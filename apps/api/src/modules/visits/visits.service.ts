import { and, desc, eq, sql } from "drizzle-orm";
import { AppError, type CreateVisitInput, type VisitListQuery } from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { clientPasses, clients, loyaltyCards, loyaltyPrograms, referrals, referralTiers, rewards, services, visits } from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";
import { CardsService } from "../cards/cards.service";
import { PassesService } from "../passes/passes.service";

export interface VisitValidationResult {
  visit: typeof visits.$inferSelect;
  card: typeof loyaltyCards.$inferSelect | null;
  program: typeof loyaltyPrograms.$inferSelect | null;
  pass: typeof clientPasses.$inferSelect | null;
  client: typeof clients.$inferSelect;
  rewardEarned: boolean;
  idempotentReplay: boolean;
}

export class VisitsService {
  public constructor(
    private readonly db: AppDatabase,
    private readonly cardsService: CardsService,
    private readonly passesService: PassesService
  ) {}

  public async validate(
    salonId: string,
    input: CreateVisitInput,
    actorUserId: string,
    membershipId: string | null
  ): Promise<VisitValidationResult> {
    return this.db.transaction(async (tx) => {
      // 1. Idempotence : une même clé dans un même salon ne crée jamais deux visites ni deux crédits
      const existingByKey = await tx
        .select()
        .from(visits)
        .where(and(eq(visits.salonId, salonId), eq(visits.idempotencyKey, input.idempotencyKey)))
        .limit(1);
      const replayed = existingByKey[0];
      if (replayed) {
        const clientRows = await tx
          .select()
          .from(clients)
          .where(and(eq(clients.id, replayed.clientId), eq(clients.salonId, salonId)))
          .limit(1);
        const client = clientRows[0];
        if (!client) {
          throw AppError.internal("VISIT_CLIENT_MISSING", "Client de la visite introuvable.");
        }
        const cardRows = replayed.cardId
          ? await tx.select().from(loyaltyCards).where(eq(loyaltyCards.id, replayed.cardId)).limit(1)
          : [];
        const programRows = replayed.programId
          ? await tx
              .select()
              .from(loyaltyPrograms)
              .where(eq(loyaltyPrograms.id, replayed.programId))
              .limit(1)
          : [];
        const passRows = replayed.passId
          ? await tx.select().from(clientPasses).where(eq(clientPasses.id, replayed.passId)).limit(1)
          : [];
        return {
          visit: replayed,
          card: cardRows[0] ?? null,
          program: programRows[0] ?? null,
          pass: passRows[0] ?? null,
          client,
          rewardEarned: replayed.rewardEarned,
          idempotentReplay: true,
        };
      }

      // 2. Verrou client : sérialise les visites d'une même personne et les crédits de sa carte
      const clientRows = await tx
        .select()
        .from(clients)
        .where(and(eq(clients.id, input.clientId), eq(clients.salonId, salonId)))
        .limit(1)
        .for("update");
      const client = clientRows[0];
      if (!client || client.status !== "ACTIVE") {
        throw AppError.notFound("CLIENT_NOT_FOUND", "Client actif introuvable dans ce salon.");
      }

      // Première visite payée du client (nécessaire pour qualifier un parrainage)
      const priorPaidVisits = await tx
        .select({ id: visits.id })
        .from(visits)
        .where(
          and(
            eq(visits.salonId, salonId),
            eq(visits.clientId, client.id),
            eq(visits.status, "VALIDATED"),
            eq(visits.isPaid, true)
          )
        )
        .limit(1);
      const isFirstPaidVisit = !priorPaidVisits[0];

      // 3. Résolution de la carte et du programme
      let card: typeof loyaltyCards.$inferSelect | null = null;
      let program: typeof loyaltyPrograms.$inferSelect | null = null;

      if (input.cardId) {
        const cardRows = await tx
          .select({ card: loyaltyCards, program: loyaltyPrograms })
          .from(loyaltyCards)
          .innerJoin(loyaltyPrograms, eq(loyaltyCards.programId, loyaltyPrograms.id))
          .where(
            and(
              eq(loyaltyCards.id, input.cardId),
              eq(loyaltyCards.salonId, salonId),
              eq(loyaltyCards.clientId, client.id)
            )
          )
          .limit(1)
          .for("update", { of: loyaltyCards });
        const found = cardRows[0];
        if (!found) {
          throw AppError.notFound("CARD_NOT_FOUND", "Carte introuvable pour ce client dans ce salon.");
        }
        if (!found.card.isActive) {
          throw AppError.conflict("CARD_REVOKED", "Cette carte est révoquée et ne peut plus être utilisée.");
        }
        card = found.card;
        program = found.program;
      } else {
        const programId =
          input.programId ??
          (
            await tx
              .select({ id: loyaltyPrograms.id })
              .from(loyaltyPrograms)
              .where(and(eq(loyaltyPrograms.salonId, salonId), eq(loyaltyPrograms.isActive, true)))
              .orderBy(loyaltyPrograms.createdAt)
              .limit(1)
          )[0]?.id;
        if (!programId) {
          throw AppError.badRequest("NO_ACTIVE_PROGRAM", "Aucun programme de fidélité actif dans ce salon.");
        }
        const programRows = await tx
          .select()
          .from(loyaltyPrograms)
          .where(and(eq(loyaltyPrograms.id, programId), eq(loyaltyPrograms.salonId, salonId)))
          .limit(1);
        program = programRows[0] ?? null;
        if (!program) {
          throw AppError.notFound("PROGRAM_NOT_FOUND", "Programme de fidélité introuvable dans ce salon.");
        }
        card = await this.cardsService.ensureCardForClient(
          tx,
          salonId,
          client.id,
          program.id,
          actorUserId
        );
      }

      if (!program || !program.isActive) {
        throw AppError.conflict("PROGRAM_INACTIVE", "Ce programme de fidélité est désactivé.");
      }

      // Verrou de la carte après résolution (couvre le cas programId / carte créée à la volée)
      const lockedCardRows = await tx
        .select()
        .from(loyaltyCards)
        .where(eq(loyaltyCards.id, card.id))
        .limit(1)
        .for("update");
      card = lockedCardRows[0] ?? card;

      if (input.serviceId) {
        const serviceRows = await tx
          .select({ id: services.id })
          .from(services)
          .where(and(eq(services.id, input.serviceId), eq(services.salonId, salonId)))
          .limit(1);
        if (!serviceRows[0]) {
          throw AppError.notFound("SERVICE_NOT_FOUND", "Prestation introuvable dans ce salon.");
        }
      }

      const visitedAt = input.visitedAt ?? new Date();

      // 4. Anti-doublon : délai minimal configurable entre deux visites validées
      if (program.minVisitIntervalMinutes > 0) {
        const lastRows = await tx
          .select({ visitedAt: visits.visitedAt })
          .from(visits)
          .where(
            and(
              eq(visits.salonId, salonId),
              eq(visits.clientId, client.id),
              eq(visits.status, "VALIDATED")
            )
          )
          .orderBy(desc(visits.visitedAt))
          .limit(1);
        const last = lastRows[0];
        const minMs = program.minVisitIntervalMinutes * 60_000;
        if (last && Math.abs(visitedAt.getTime() - last.visitedAt.getTime()) < minMs) {
          const nextEligibleAt = new Date(last.visitedAt.getTime() + minMs).toISOString();
          throw AppError.conflict(
            "VISIT_TOO_SOON",
            `Une visite a déjà été validée moins de ${program.minVisitIntervalMinutes} minute(s) avant cet horaire.`,
            { minIntervalMinutes: program.minVisitIntervalMinutes, lastVisitAt: last.visitedAt.toISOString(), nextEligibleAt }
          );
        }
      }

      // 5. Calcul déterministe des points / tampons (uniquement si la prestation est payée)
      let stampsAwarded = 0;
      let pointsAwarded = 0;
      let rewardEarned = false;
      let nextStamps = card.currentStamps;
      let nextPoints = card.currentPoints;
      let nextRewardsEarned = card.rewardsEarned;

      if (input.isPaid) {
        if (program.type === "STAMPS") {
          stampsAwarded = 1;
          nextStamps += 1;
          const target = program.stampsTarget ?? 10;
          if (nextStamps >= target) {
            nextStamps -= target;
            nextRewardsEarned += 1;
            rewardEarned = true;
          }
        } else {
          pointsAwarded = program.pointsPerVisit;
          if (program.pointsPerXafThreshold && (input.amountXaf ?? 0) > 0) {
            pointsAwarded += Math.floor((input.amountXaf ?? 0) / program.pointsPerXafThreshold);
          }
          nextPoints += pointsAwarded;
          if (program.rewardPointsThreshold && nextPoints >= program.rewardPointsThreshold) {
            nextPoints -= program.rewardPointsThreshold;
            nextRewardsEarned += 1;
            rewardEarned = true;
          }
        }
      }

      const now = new Date();
      const inserted = await tx
        .insert(visits)
        .values({
          salonId,
          clientId: client.id,
          programId: program.id,
          serviceId: input.serviceId ?? null,
          cardId: card.id,
          passId: input.passId ?? null,
          performedByMembershipId: membershipId,
          visitedAt,
          amountXaf: input.amountXaf ?? null,
          isPaid: input.isPaid,
          status: "VALIDATED",
          stampsAwarded,
          pointsAwarded,
          rewardEarned,
          idempotencyKey: input.idempotencyKey,
          source: input.source,
        })
        .returning();
      const visit = inserted[0];
      if (!visit) {
        throw AppError.internal("VISIT_CREATE_FAILED", "Impossible d'enregistrer la visite.");
      }

      if (stampsAwarded > 0 || pointsAwarded > 0 || rewardEarned) {
        const updatedCard = await tx
          .update(loyaltyCards)
          .set({
            currentStamps: nextStamps,
            currentPoints: nextPoints,
            rewardsEarned: nextRewardsEarned,
            updatedAt: now,
          })
          .where(eq(loyaltyCards.id, card.id))
          .returning();
        if (updatedCard[0]) card = updatedCard[0];
      }

      // 5 bis. Décompte d'une séance de forfait prépayé (même transaction que la visite)
      let pass: typeof clientPasses.$inferSelect | null = null;
      if (input.passId) {
        const consumed = await this.passesService.consumeForVisit(tx, {
          salonId,
          clientId: client.id,
          passId: input.passId,
          visitId: visit.id,
          serviceId: input.serviceId ?? null,
          actorUserId,
        });
        pass = consumed.pass;
      }

      const lastVisitAt = client.lastVisitAt
        ? new Date(Math.max(client.lastVisitAt.getTime(), visitedAt.getTime()))
        : visitedAt;
      await tx
        .update(clients)
        .set({ lastVisitAt, updatedAt: now })
        .where(eq(clients.id, client.id));

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "VISIT_VALIDATED",
        entityType: "visit",
        entityId: visit.id,
        metadata: {
          clientId: client.id,
          cardId: card.id,
          programId: program.id,
          passId: visit.passId,
          amountXaf: visit.amountXaf,
          isPaid: visit.isPaid,
          stampsAwarded,
          pointsAwarded,
          rewardEarned,
          source: input.source,
        },
      });
      if (rewardEarned) {
        await recordAuditLog(tx, {
          salonId,
          actorUserId,
          action: "LOYALTY_REWARD_EARNED",
          entityType: "loyalty_card",
          entityId: card.id,
          metadata: { clientId: client.id, programId: program.id, rewardLabel: program.rewardLabel },
        });
      }

      // 6. Qualification du parrainage : première visite payée du filleul
      if (isFirstPaidVisit && client.referredByClientId) {
        const referralRows = await tx
          .select()
          .from(referrals)
          .where(
            and(
              eq(referrals.salonId, salonId),
              eq(referrals.referredClientId, client.id),
              eq(referrals.referrerClientId, client.referredByClientId)
            )
          )
          .limit(1);
        const referral = referralRows[0];
        if (referral && referral.status === "PENDING") {
          const now = new Date();
          const updatedReferral = await tx
            .update(referrals)
            .set({
              status: "QUALIFIED",
              qualifiedVisitId: visit.id,
              qualifiedAt: now,
              updatedAt: now,
            })
            .where(eq(referrals.id, referral.id))
            .returning();

          // Compter les filleuls qualifiés du parrain
          const qualifiedCountRows = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(referrals)
            .where(
              and(
                eq(referrals.salonId, salonId),
                eq(referrals.referrerClientId, client.referredByClientId),
                eq(referrals.status, "QUALIFIED")
              )
            );
          const qualifiedCount = Number(qualifiedCountRows[0]?.count ?? 0);

          // Trouver le palier exactement atteint par ce nouveau filleul
          const tierRows = await tx
            .select()
            .from(referralTiers)
            .where(
              and(
                eq(referralTiers.salonId, salonId),
                eq(referralTiers.isActive, true),
                eq(referralTiers.validatedReferralsRequired, qualifiedCount)
              )
            )
            .limit(1);
          const tier = tierRows[0];
          if (tier) {
            // Émettre une récompense au parrain (idempotente via l'index unique source)
            const benefitType = tier.benefitType as "PERCENT" | "AMOUNT" | "FREE_SERVICE";
            const label = `Parrainage : ${tier.validatedReferralsRequired} filleul(s) validé(s)`;
            const expiresAt = tier.validityDays ? new Date(Date.now() + tier.validityDays * 24 * 60 * 60 * 1000) : null;
            const insertedReward = await tx
              .insert(rewards)
              .values({
                salonId,
                clientId: client.referredByClientId,
                sourceType: "REFERRAL_TIER",
                sourceId: tier.id,
                label,
                benefitType,
                benefitValue: tier.benefitValue,
                serviceScope: tier.serviceScope,
                serviceIdsJson: tier.serviceIdsJson ?? null,
                status: "AVAILABLE",
                remainingUses: tier.maxUsesPerReward,
                expiresAt,
              })
              .onConflictDoNothing()
              .returning();
            if (insertedReward[0]) {
              await recordAuditLog(tx, {
                salonId,
                actorUserId,
                action: "LOYALTY_REWARD_ISSUED",
                entityType: "reward",
                entityId: insertedReward[0].id,
                metadata: {
                  referrerClientId: client.referredByClientId,
                  referredClientId: client.id,
                  tierId: tier.id,
                  benefitType,
                  benefitValue: tier.benefitValue,
                },
              });
            }
          }

          await recordAuditLog(tx, {
            salonId,
            actorUserId,
            action: "REFERRAL_QUALIFIED",
            entityType: "referral",
            entityId: referral.id,
            metadata: {
              referrerClientId: client.referredByClientId,
              referredClientId: client.id,
              visitId: visit.id,
              qualifiedCount,
            },
          });
        }
      }

      return { visit, card, program, pass, client, rewardEarned, idempotentReplay: false };
    });
  }

  public async list(salonId: string, query: VisitListQuery) {
    const offset = (query.page - 1) * query.limit;
    const conditions = [eq(visits.salonId, salonId)];
    if (query.clientId) conditions.push(eq(visits.clientId, query.clientId));
    if (query.status) conditions.push(eq(visits.status, query.status));
    const whereClause = and(...conditions);

    const [rows, countRows] = await Promise.all([
      this.db
        .select({
          visit: visits,
          client: {
            id: clients.id,
            clientNumber: clients.clientNumber,
            firstName: clients.firstName,
            lastName: clients.lastName,
          },
          serviceName: services.name,
          programName: loyaltyPrograms.name,
        })
        .from(visits)
        .innerJoin(clients, eq(visits.clientId, clients.id))
        .leftJoin(services, eq(visits.serviceId, services.id))
        .leftJoin(loyaltyPrograms, eq(visits.programId, loyaltyPrograms.id))
        .where(whereClause)
        .orderBy(desc(visits.visitedAt))
        .limit(query.limit)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(visits)
        .where(whereClause),
    ]);

    return {
      data: rows.map((row) => ({
        ...row.visit,
        client: row.client,
        serviceName: row.serviceName,
        programName: row.programName,
      })),
      pagination: { page: query.page, limit: query.limit, total: countRows[0]?.count ?? 0 },
    };
  }

  /** Annulation tracée avec inversion des crédits attribués par la visite. */
  public async cancel(
    salonId: string,
    visitId: string,
    reason: string,
    actorUserId: string,
    membershipId: string | null
  ) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(visits)
        .where(and(eq(visits.id, visitId), eq(visits.salonId, salonId)))
        .limit(1)
        .for("update");
      const visit = rows[0];
      if (!visit) {
        throw AppError.notFound("VISIT_NOT_FOUND", "Visite introuvable dans ce salon.");
      }
      if (visit.status === "CANCELLED") {
        throw AppError.conflict("VISIT_ALREADY_CANCELLED", "Cette visite est déjà annulée.");
      }

      const now = new Date();
      const updatedRows = await tx
        .update(visits)
        .set({
          status: "CANCELLED",
          cancelledAt: now,
          cancelReason: reason,
          cancelledByMembershipId: membershipId,
          updatedAt: now,
        })
        .where(eq(visits.id, visitId))
        .returning();
      const cancelled = updatedRows[0];
      if (!cancelled) {
        throw AppError.internal("VISIT_CANCEL_FAILED", "Impossible d'annuler la visite.");
      }

      let card: typeof loyaltyCards.$inferSelect | null = null;
      if (visit.cardId && (visit.stampsAwarded > 0 || visit.pointsAwarded > 0 || visit.rewardEarned)) {
        const cardRows = await tx
          .select()
          .from(loyaltyCards)
          .where(and(eq(loyaltyCards.id, visit.cardId), eq(loyaltyCards.salonId, salonId)))
          .limit(1)
          .for("update");
        if (cardRows[0]) {
          const debitRows = await tx
            .update(loyaltyCards)
            .set({
              currentStamps: sql`GREATEST(0, ${loyaltyCards.currentStamps} - ${visit.stampsAwarded})`,
              currentPoints: sql`GREATEST(0, ${loyaltyCards.currentPoints} - ${visit.pointsAwarded})`,
              ...(visit.rewardEarned
                ? { rewardsEarned: sql`GREATEST(0, ${loyaltyCards.rewardsEarned} - 1)` }
                : {}),
              updatedAt: now,
            })
            .where(eq(loyaltyCards.id, visit.cardId))
            .returning();
          card = debitRows[0] ?? cardRows[0];
        }
      }

      let pass: typeof clientPasses.$inferSelect | null = null;
      if (visit.passId) {
        pass = await this.passesService.refundForVisit(tx, {
          salonId,
          visitId,
          passId: visit.passId,
          actorUserId,
        });
      }

      const latest = await tx
        .select({ visitedAt: visits.visitedAt })
        .from(visits)
        .where(
          and(
            eq(visits.salonId, salonId),
            eq(visits.clientId, visit.clientId),
            eq(visits.status, "VALIDATED")
          )
        )
        .orderBy(desc(visits.visitedAt))
        .limit(1);
      await tx
        .update(clients)
        .set({ lastVisitAt: latest[0]?.visitedAt ?? null, updatedAt: now })
        .where(and(eq(clients.id, visit.clientId), eq(clients.salonId, salonId)));

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "VISIT_CANCELLED",
        entityType: "visit",
        entityId: visitId,
        severity: "WARN",
        metadata: {
          clientId: visit.clientId,
          reason,
          stampsReversed: visit.stampsAwarded,
          pointsReversed: visit.pointsAwarded,
          rewardReversed: visit.rewardEarned,
          passId: visit.passId,
          passRefunded: Boolean(pass),
        },
      });

      return { visit: cancelled, card, pass };
    });
  }
}
