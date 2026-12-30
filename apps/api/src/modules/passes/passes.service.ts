import { and, asc, desc, eq, lte, or, sql } from "drizzle-orm";
import {
  AppError,
  type CancelPassInput,
  type ClientPassListQuery,
  type ConsumePassInput,
  type CreateClientPassInput,
  type CreatePassPlanInput,
  type ExtendPassInput,
  type GiftPassInput,
  type PassReminderQuery,
  type SalonPassListQuery,
  type UpdatePassPlanInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import {
  clientPasses,
  clients,
  passPlans,
  passTransactions,
  services,
} from "../../db/schema";
import type { DbExecutor, DbTx } from "../../services/audit.service";
import { recordAuditLog } from "../../services/audit.service";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface PassActor {
  userId: string;
  membershipId: string | null;
}

export class PassesService {
  public constructor(private readonly db: AppDatabase) {}

  /* ---------------------------------------------------------------------- */
  /* Catalogue des forfaits                                                 */
  /* ---------------------------------------------------------------------- */

  public async listPlans(salonId: string, includeInactive: boolean) {
    const conditions = [eq(passPlans.salonId, salonId)];
    if (!includeInactive) conditions.push(eq(passPlans.isActive, true));
    return this.db
      .select()
      .from(passPlans)
      .where(and(...conditions))
      .orderBy(asc(passPlans.name));
  }

  public async createPlan(salonId: string, input: CreatePassPlanInput, actorUserId: string) {
    return this.db.transaction(async (tx) => {
      if (input.serviceId) await this.assertServiceInSalon(tx, salonId, input.serviceId);
      const inserted = await tx
        .insert(passPlans)
        .values({
          salonId,
          name: input.name,
          description: input.description ?? null,
          sessionLabel: input.sessionLabel,
          sessionCount: input.sessionCount,
          validityDays: input.validityDays,
          priceXaf: input.priceXaf,
          serviceId: input.serviceId ?? null,
          isActive: input.isActive,
        })
        .returning();
      const created = inserted[0];
      if (!created) {
        throw AppError.internal("PASS_PLAN_CREATE_FAILED", "Impossible de créer le forfait.");
      }
      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "PASS_PLAN_CREATED",
        entityType: "pass_plan",
        entityId: created.id,
        metadata: {
          sessionCount: created.sessionCount,
          validityDays: created.validityDays,
          priceXaf: created.priceXaf,
        },
      });
      return created;
    });
  }

  public async updatePlan(
    salonId: string,
    planId: string,
    input: UpdatePassPlanInput,
    actorUserId: string
  ) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(passPlans)
        .where(and(eq(passPlans.id, planId), eq(passPlans.salonId, salonId)))
        .limit(1)
        .for("update");
      if (!rows[0]) {
        throw AppError.notFound("PASS_PLAN_NOT_FOUND", "Forfait introuvable dans ce salon.");
      }
      if (input.serviceId) await this.assertServiceInSalon(tx, salonId, input.serviceId);
      const updatedRows = await tx
        .update(passPlans)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.sessionLabel !== undefined ? { sessionLabel: input.sessionLabel } : {}),
          ...(input.sessionCount !== undefined ? { sessionCount: input.sessionCount } : {}),
          ...(input.validityDays !== undefined ? { validityDays: input.validityDays } : {}),
          ...(input.priceXaf !== undefined ? { priceXaf: input.priceXaf } : {}),
          ...(input.serviceId !== undefined ? { serviceId: input.serviceId } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(passPlans.id, planId), eq(passPlans.salonId, salonId)))
        .returning();
      const updated = updatedRows[0];
      if (!updated) {
        throw AppError.internal("PASS_PLAN_UPDATE_FAILED", "Impossible de modifier le forfait.");
      }
      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "PASS_PLAN_UPDATED",
        entityType: "pass_plan",
        entityId: planId,
        metadata: { isActive: updated.isActive, sessionCount: updated.sessionCount },
      });
      return updated;
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Forfaits des clients                                                   */
  /* ---------------------------------------------------------------------- */

  /** Passe en EXPIRED les forfaits actifs dont la date de fin est dépassée. */
  public async expireOverdue(
    executor: DbExecutor,
    salonId: string,
    clientId?: string
  ): Promise<void> {
    const conditions = [
      eq(clientPasses.salonId, salonId),
      eq(clientPasses.status, "ACTIVE"),
      lte(clientPasses.expiresAt, new Date()),
    ];
    if (clientId) conditions.push(eq(clientPasses.clientId, clientId));
    await executor
      .update(clientPasses)
      .set({ status: "EXPIRED", updatedAt: new Date() })
      .where(and(...conditions));
  }

  public async listSalonPasses(salonId: string, query: SalonPassListQuery) {
    await this.expireOverdue(this.db, salonId);
    const conditions = [eq(clientPasses.salonId, salonId)];
    if (query.status) conditions.push(eq(clientPasses.status, query.status));
    if (query.clientId) conditions.push(eq(clientPasses.clientId, query.clientId));
    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [rows, countRows] = await Promise.all([
      this.db
        .select({
          pass: clientPasses,
          client: {
            id: clients.id,
            clientNumber: clients.clientNumber,
            firstName: clients.firstName,
            lastName: clients.lastName,
            phoneE164: clients.phoneE164,
          },
        })
        .from(clientPasses)
        .innerJoin(clients, eq(clientPasses.clientId, clients.id))
        .where(whereClause)
        .orderBy(desc(clientPasses.createdAt))
        .limit(query.limit)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(clientPasses)
        .where(whereClause),
    ]);

    return {
      data: rows.map((row) => ({ ...row.pass, client: row.client })),
      pagination: { page: query.page, limit: query.limit, total: countRows[0]?.count ?? 0 },
    };
  }

  public async listClientPasses(
    salonId: string,
    clientId: string,
    query?: ClientPassListQuery
  ) {
    await this.assertClientInSalon(this.db, salonId, clientId);
    await this.expireOverdue(this.db, salonId, clientId);
    const conditions = [eq(clientPasses.salonId, salonId), eq(clientPasses.clientId, clientId)];
    if (query?.status) conditions.push(eq(clientPasses.status, query.status));
    return this.db
      .select()
      .from(clientPasses)
      .where(and(...conditions))
      .orderBy(desc(clientPasses.createdAt));
  }

  public async getPassDetail(salonId: string, clientId: string, passId: string) {
    await this.expireOverdue(this.db, salonId, clientId);
    const rows = await this.db
      .select()
      .from(clientPasses)
      .where(
        and(
          eq(clientPasses.id, passId),
          eq(clientPasses.salonId, salonId),
          eq(clientPasses.clientId, clientId)
        )
      )
      .limit(1);
    const pass = rows[0];
    if (!pass) {
      throw AppError.notFound(
        "PASS_NOT_FOUND",
        "Forfait introuvable pour ce client dans ce salon."
      );
    }
    const transactions = await this.db
      .select()
      .from(passTransactions)
      .where(eq(passTransactions.passId, passId))
      .orderBy(desc(passTransactions.createdAt));
    return { pass, transactions };
  }

  public async purchase(
    salonId: string,
    clientId: string,
    input: CreateClientPassInput,
    actor: PassActor
  ) {
    return this.db.transaction(async (tx) => {
      const clientRows = await tx
        .select({ id: clients.id, status: clients.status })
        .from(clients)
        .where(and(eq(clients.id, clientId), eq(clients.salonId, salonId)))
        .limit(1)
        .for("update");
      const client = clientRows[0];
      if (!client || client.status !== "ACTIVE") {
        throw AppError.notFound("CLIENT_NOT_FOUND", "Client actif introuvable dans ce salon.");
      }

      const planRows = await tx
        .select()
        .from(passPlans)
        .where(and(eq(passPlans.id, input.planId), eq(passPlans.salonId, salonId)))
        .limit(1);
      const plan = planRows[0];
      if (!plan || !plan.isActive) {
        throw AppError.notFound(
          "PASS_PLAN_NOT_FOUND",
          "Forfait introuvable ou désactivé dans ce salon."
        );
      }

      const now = new Date();
      const purchasedAt = input.purchasedAt ?? now;
      const expiresAt =
        input.expiresAt ?? new Date(purchasedAt.getTime() + plan.validityDays * DAY_MS);
      if (expiresAt.getTime() <= purchasedAt.getTime()) {
        throw AppError.badRequest(
          "INVALID_PASS_DATES",
          "La date d'expiration doit être postérieure à la date d'achat."
        );
      }
      const status = expiresAt.getTime() <= now.getTime() ? "EXPIRED" : "ACTIVE";

      const inserted = await tx
        .insert(clientPasses)
        .values({
          salonId,
          clientId,
          planId: plan.id,
          planName: plan.name,
          sessionLabel: plan.sessionLabel,
          serviceId: plan.serviceId,
          totalSessions: plan.sessionCount,
          remainingSessions: plan.sessionCount,
          priceXaf: input.priceXaf ?? plan.priceXaf,
          purchasedAt,
          expiresAt,
          status,
          notes: input.notes ?? null,
          createdByMembershipId: actor.membershipId,
        })
        .returning();
      const pass = inserted[0];
      if (!pass) {
        throw AppError.internal("PASS_CREATE_FAILED", "Impossible d'enregistrer le forfait.");
      }

      const transaction = await this.recordTransaction(tx, {
        salonId,
        passId: pass.id,
        clientId,
        visitId: null,
        type: "PURCHASE",
        sessionsDelta: plan.sessionCount,
        remainingAfter: plan.sessionCount,
        reason: "Achat du forfait",
        actorUserId: actor.userId,
      });

      await recordAuditLog(tx, {
        salonId,
        actorUserId: actor.userId,
        action: "PASS_PURCHASED",
        entityType: "client_pass",
        entityId: pass.id,
        metadata: {
          clientId,
          planId: plan.id,
          totalSessions: plan.sessionCount,
          priceXaf: pass.priceXaf,
          expiresAt: expiresAt.toISOString(),
        },
      });

      return { pass, transaction };
    });
  }

  public async consumeManual(
    salonId: string,
    clientId: string,
    passId: string,
    input: ConsumePassInput,
    actor: PassActor
  ) {
    return this.db.transaction(async (tx) => {
      const pass = await this.lockPass(tx, salonId, clientId, passId);
      const reason = input.reason?.trim() || "Utilisation manuelle";
      const result = await this.applyConsume(tx, pass, {
        sessions: input.sessions,
        reason,
        actor,
        visitId: null,
      });
      await recordAuditLog(tx, {
        salonId,
        actorUserId: actor.userId,
        action: "PASS_CONSUMED",
        entityType: "client_pass",
        entityId: pass.id,
        metadata: {
          clientId,
          sessions: input.sessions,
          remainingAfter: result.pass.remainingSessions,
          manual: true,
        },
      });
      return result;
    });
  }

  /**
   * Consomme une séance du forfait lors de la validation d'une visite.
   * Appelé dans la transaction de la visite : toute erreur annule la visite.
   */
  public async consumeForVisit(
    tx: DbTx,
    params: {
      salonId: string;
      clientId: string;
      passId: string;
      visitId: string;
      serviceId: string | null;
      actorUserId: string;
    }
  ): Promise<{ pass: typeof clientPasses.$inferSelect; transaction: typeof passTransactions.$inferSelect }> {
    const pass = await this.lockPass(tx, params.salonId, params.clientId, params.passId);
    if (pass.status === "CANCELLED") {
      throw AppError.conflict("PASS_CANCELLED", "Ce forfait a été annulé.");
    }
    const now = new Date();
    if (pass.expiresAt.getTime() <= now.getTime()) {
      if (pass.status !== "EXPIRED") {
        await tx
          .update(clientPasses)
          .set({ status: "EXPIRED", updatedAt: now })
          .where(eq(clientPasses.id, pass.id));
      }
      throw AppError.conflict("PASS_EXPIRED", "Ce forfait est expiré.");
    }
    if (pass.remainingSessions <= 0 || pass.status === "EXHAUSTED") {
      throw AppError.conflict("PASS_EXHAUSTED", "Ce forfait n'a plus de séance disponible.");
    }
    if (pass.serviceId && pass.serviceId !== params.serviceId) {
      throw AppError.conflict(
        "PASS_SERVICE_MISMATCH",
        "Ce forfait est réservé à une autre prestation.",
        { passServiceId: pass.serviceId, visitServiceId: params.serviceId }
      );
    }

    const { pass: updated, transaction } = await this.applyConsume(tx, pass, {
      sessions: 1,
      reason: "Visite validée",
      actor: { userId: params.actorUserId, membershipId: null },
      visitId: params.visitId,
    });

    await recordAuditLog(tx, {
      salonId: params.salonId,
      actorUserId: params.actorUserId,
      action: "PASS_CONSUMED",
      entityType: "client_pass",
      entityId: pass.id,
      metadata: {
        clientId: params.clientId,
        visitId: params.visitId,
        sessions: 1,
        remainingAfter: updated.remainingSessions,
      },
    });

    return { pass: updated, transaction };
  }

  /** Restitue une séance lorsqu'une visite ayant consommé un forfait est annulée. */
  public async refundForVisit(
    tx: DbTx,
    params: {
      salonId: string;
      visitId: string;
      passId: string;
      actorUserId: string;
    }
  ): Promise<typeof clientPasses.$inferSelect | null> {
    const rows = await tx
      .select()
      .from(clientPasses)
      .where(and(eq(clientPasses.id, params.passId), eq(clientPasses.salonId, params.salonId)))
      .limit(1)
      .for("update");
    const pass = rows[0];
    if (!pass || pass.status === "CANCELLED") return pass ?? null;

    const now = new Date();
    const nextRemaining = pass.remainingSessions + 1;
    const nextStatus = pass.expiresAt.getTime() <= now.getTime() ? "EXPIRED" : "ACTIVE";
    const updatedRows = await tx
      .update(clientPasses)
      .set({
        remainingSessions: nextRemaining,
        status: nextStatus,
        updatedAt: now,
      })
      .where(eq(clientPasses.id, pass.id))
      .returning();
    const updated = updatedRows[0] ?? pass;

    await this.recordTransaction(tx, {
      salonId: params.salonId,
      passId: pass.id,
      clientId: pass.clientId,
      visitId: params.visitId,
      type: "REFUND",
      sessionsDelta: 1,
      remainingAfter: nextRemaining,
      reason: "Annulation de la visite",
      actorUserId: params.actorUserId,
    });
    await recordAuditLog(tx, {
      salonId: params.salonId,
      actorUserId: params.actorUserId,
      action: "PASS_REFUNDED",
      entityType: "client_pass",
      entityId: pass.id,
      severity: "WARN",
      metadata: {
        clientId: pass.clientId,
        visitId: params.visitId,
        remainingAfter: nextRemaining,
      },
    });
    return updated;
  }

  public async gift(
    salonId: string,
    clientId: string,
    passId: string,
    input: GiftPassInput,
    actor: PassActor
  ) {
    return this.db.transaction(async (tx) => {
      const pass = await this.lockPass(tx, salonId, clientId, passId);
      if (pass.status === "CANCELLED") {
        throw AppError.conflict("PASS_CANCELLED", "Impossible de modifier un forfait annulé.");
      }
      const now = new Date();
      const nextRemaining = pass.remainingSessions + input.sessions;
      const nextTotal = pass.totalSessions + input.sessions;
      const nextStatus = pass.expiresAt.getTime() <= now.getTime() ? "EXPIRED" : "ACTIVE";
      const updatedRows = await tx
        .update(clientPasses)
        .set({
          remainingSessions: nextRemaining,
          totalSessions: nextTotal,
          status: nextStatus,
          updatedAt: now,
        })
        .where(eq(clientPasses.id, pass.id))
        .returning();
      const updated = updatedRows[0];
      if (!updated) {
        throw AppError.internal("PASS_GIFT_FAILED", "Impossible d'ajouter la séance offerte.");
      }
      const transaction = await this.recordTransaction(tx, {
        salonId,
        passId: pass.id,
        clientId,
        visitId: null,
        type: "GIFT",
        sessionsDelta: input.sessions,
        remainingAfter: nextRemaining,
        reason: input.reason,
        actorUserId: actor.userId,
      });
      await recordAuditLog(tx, {
        salonId,
        actorUserId: actor.userId,
        action: "PASS_GIFTED",
        entityType: "client_pass",
        entityId: pass.id,
        metadata: {
          clientId,
          sessions: input.sessions,
          reason: input.reason,
          remainingAfter: nextRemaining,
        },
      });
      return { pass: updated, transaction };
    });
  }

  public async extend(
    salonId: string,
    clientId: string,
    passId: string,
    input: ExtendPassInput,
    actor: PassActor
  ) {
    return this.db.transaction(async (tx) => {
      const pass = await this.lockPass(tx, salonId, clientId, passId);
      if (pass.status === "CANCELLED") {
        throw AppError.conflict("PASS_CANCELLED", "Impossible de prolonger un forfait annulé.");
      }
      const now = new Date();
      const previousExpiresAt = pass.expiresAt;
      let newExpiresAt: Date;
      if (input.expiresAt) {
        newExpiresAt = input.expiresAt;
      } else {
        const base =
          previousExpiresAt.getTime() > now.getTime() ? previousExpiresAt : now;
        newExpiresAt = new Date(base.getTime() + (input.additionalDays ?? 0) * DAY_MS);
      }
      if (
        newExpiresAt.getTime() <= previousExpiresAt.getTime() ||
        newExpiresAt.getTime() <= now.getTime()
      ) {
        throw AppError.badRequest(
          "INVALID_EXTENSION",
          "La nouvelle date d'expiration doit être postérieure à l'actuelle et au présent."
        );
      }
      const nextStatus = pass.remainingSessions === 0 ? "EXHAUSTED" : "ACTIVE";
      const updatedRows = await tx
        .update(clientPasses)
        .set({ expiresAt: newExpiresAt, status: nextStatus, updatedAt: now })
        .where(eq(clientPasses.id, pass.id))
        .returning();
      const updated = updatedRows[0];
      if (!updated) {
        throw AppError.internal("PASS_EXTEND_FAILED", "Impossible de prolonger le forfait.");
      }
      const reason =
        input.reason?.trim() ||
        (input.additionalDays
          ? `Prolongation de ${input.additionalDays} jour(s)`
          : "Prolongation de la date d'expiration");
      const transaction = await this.recordTransaction(tx, {
        salonId,
        passId: pass.id,
        clientId,
        visitId: null,
        type: "EXTEND",
        sessionsDelta: 0,
        remainingAfter: updated.remainingSessions,
        reason,
        actorUserId: actor.userId,
      });
      await recordAuditLog(tx, {
        salonId,
        actorUserId: actor.userId,
        action: "PASS_EXTENDED",
        entityType: "client_pass",
        entityId: pass.id,
        metadata: {
          clientId,
          previousExpiresAt: previousExpiresAt.toISOString(),
          newExpiresAt: newExpiresAt.toISOString(),
        },
      });
      return { pass: updated, transaction };
    });
  }

  public async cancel(
    salonId: string,
    clientId: string,
    passId: string,
    input: CancelPassInput,
    actor: PassActor
  ) {
    return this.db.transaction(async (tx) => {
      const pass = await this.lockPass(tx, salonId, clientId, passId);
      if (pass.status === "CANCELLED") {
        throw AppError.conflict("PASS_ALREADY_CANCELLED", "Ce forfait est déjà annulé.");
      }
      const now = new Date();
      const forfeited = pass.remainingSessions;
      const updatedRows = await tx
        .update(clientPasses)
        .set({
          remainingSessions: 0,
          status: "CANCELLED",
          cancelledAt: now,
          cancelReason: input.reason,
          updatedAt: now,
        })
        .where(eq(clientPasses.id, pass.id))
        .returning();
      const updated = updatedRows[0];
      if (!updated) {
        throw AppError.internal("PASS_CANCEL_FAILED", "Impossible d'annuler le forfait.");
      }
      const transaction = await this.recordTransaction(tx, {
        salonId,
        passId: pass.id,
        clientId,
        visitId: null,
        type: "CANCEL",
        sessionsDelta: -forfeited,
        remainingAfter: 0,
        reason: input.reason,
        actorUserId: actor.userId,
      });
      await recordAuditLog(tx, {
        salonId,
        actorUserId: actor.userId,
        action: "PASS_CANCELLED",
        entityType: "client_pass",
        entityId: pass.id,
        severity: "WARN",
        metadata: { clientId, reason: input.reason, sessionsForfeited: forfeited },
      });
      return { pass: updated, transaction };
    });
  }

  /** Forfaits actifs à relancer : solde faible ou expiration proche. */
  public async listToRemind(salonId: string, query: PassReminderQuery) {
    await this.expireOverdue(this.db, salonId);
    const now = new Date();
    const soon = new Date(now.getTime() + query.days * DAY_MS);
    const rows = await this.db
      .select({
        pass: clientPasses,
        client: {
          id: clients.id,
          clientNumber: clients.clientNumber,
          firstName: clients.firstName,
          lastName: clients.lastName,
          phoneE164: clients.phoneE164,
        },
      })
      .from(clientPasses)
      .innerJoin(clients, eq(clientPasses.clientId, clients.id))
      .where(
        and(
          eq(clientPasses.salonId, salonId),
          eq(clientPasses.status, "ACTIVE"),
          eq(clients.status, "ACTIVE"),
          or(
            lte(clientPasses.remainingSessions, query.lowThreshold),
            lte(clientPasses.expiresAt, soon)
          )
        )
      )
      .orderBy(asc(clientPasses.expiresAt));
    return rows.map(({ pass, client }) => {
      const reasons: string[] = [];
      if (pass.remainingSessions <= query.lowThreshold) reasons.push("LOW_BALANCE");
      if (pass.expiresAt.getTime() <= soon.getTime()) reasons.push("EXPIRING_SOON");
      return { ...pass, client, reminderReasons: reasons };
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Internes                                                               */
  /* ---------------------------------------------------------------------- */

  private async assertServiceInSalon(tx: DbExecutor, salonId: string, serviceId: string) {
    const rows = await tx
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.salonId, salonId)))
      .limit(1);
    if (!rows[0]) {
      throw AppError.notFound("SERVICE_NOT_FOUND", "Prestation introuvable dans ce salon.");
    }
  }

  private async assertClientInSalon(executor: DbExecutor, salonId: string, clientId: string) {
    const rows = await executor
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.salonId, salonId)))
      .limit(1);
    if (!rows[0]) {
      throw AppError.notFound("CLIENT_NOT_FOUND", "Client introuvable dans ce salon.");
    }
  }

  private async lockPass(
    tx: DbTx,
    salonId: string,
    clientId: string,
    passId: string
  ): Promise<typeof clientPasses.$inferSelect> {
    const rows = await tx
      .select()
      .from(clientPasses)
      .where(
        and(
          eq(clientPasses.id, passId),
          eq(clientPasses.salonId, salonId),
          eq(clientPasses.clientId, clientId)
        )
      )
      .limit(1)
      .for("update");
    const pass = rows[0];
    if (!pass) {
      throw AppError.notFound(
        "PASS_NOT_FOUND",
        "Forfait introuvable pour ce client dans ce salon."
      );
    }
    return pass;
  }

  private async applyConsume(
    tx: DbTx,
    pass: typeof clientPasses.$inferSelect,
    params: {
      sessions: number;
      reason: string;
      actor: PassActor;
      visitId: string | null;
    }
  ): Promise<{ pass: typeof clientPasses.$inferSelect; transaction: typeof passTransactions.$inferSelect }> {
    if (pass.status === "CANCELLED") {
      throw AppError.conflict("PASS_CANCELLED", "Ce forfait a été annulé.");
    }
    const now = new Date();
    if (pass.status === "EXPIRED" || pass.expiresAt.getTime() <= now.getTime()) {
      if (pass.status !== "EXPIRED") {
        await tx
          .update(clientPasses)
          .set({ status: "EXPIRED", updatedAt: now })
          .where(eq(clientPasses.id, pass.id));
      }
      throw AppError.conflict("PASS_EXPIRED", "Ce forfait est expiré.");
    }
    const remaining = pass.remainingSessions;
    if (remaining <= 0 || pass.status === "EXHAUSTED") {
      throw AppError.conflict("PASS_EXHAUSTED", "Ce forfait n'a plus de séance disponible.");
    }
    if (params.sessions > remaining) {
      throw AppError.conflict(
        "PASS_INSUFFICIENT_SESSIONS",
        `Ce forfait ne contient que ${remaining} ${pass.sessionLabel}(s) restante(s).`,
        { remainingSessions: remaining, requested: params.sessions }
      );
    }
    const nextRemaining = remaining - params.sessions;
    const nextStatus = nextRemaining === 0 ? "EXHAUSTED" : "ACTIVE";
    const updatedRows = await tx
      .update(clientPasses)
      .set({ remainingSessions: nextRemaining, status: nextStatus, updatedAt: now })
      .where(eq(clientPasses.id, pass.id))
      .returning();
    const updated = updatedRows[0];
    if (!updated) {
      throw AppError.internal("PASS_CONSUME_FAILED", "Impossible de décompter la séance.");
    }
    const transaction = await this.recordTransaction(tx, {
      salonId: pass.salonId,
      passId: pass.id,
      clientId: pass.clientId,
      visitId: params.visitId,
      type: "CONSUME",
      sessionsDelta: -params.sessions,
      remainingAfter: nextRemaining,
      reason: params.reason,
      actorUserId: params.actor.userId,
    });
    return { pass: updated, transaction };
  }

  private async recordTransaction(
    tx: DbExecutor,
    entry: {
      salonId: string;
      passId: string;
      clientId: string;
      visitId: string | null;
      type: "PURCHASE" | "CONSUME" | "GIFT" | "EXTEND" | "CANCEL" | "REFUND";
      sessionsDelta: number;
      remainingAfter: number;
      reason: string;
      actorUserId: string | null;
    }
  ): Promise<typeof passTransactions.$inferSelect> {
    const inserted = await tx
      .insert(passTransactions)
      .values({
        salonId: entry.salonId,
        passId: entry.passId,
        clientId: entry.clientId,
        visitId: entry.visitId,
        type: entry.type,
        sessionsDelta: entry.sessionsDelta,
        remainingAfter: entry.remainingAfter,
        reason: entry.reason,
        actorUserId: entry.actorUserId,
      })
      .returning();
    const created = inserted[0];
    if (!created) {
      throw AppError.internal("PASS_TRANSACTION_FAILED", "Impossible d'enregistrer le mouvement du forfait.");
    }
    return created;
  }
}
