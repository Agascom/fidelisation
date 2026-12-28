import { and, desc, eq } from "drizzle-orm";
import {
  AppError,
  type CreateSubscriptionInput,
  type UpdateSubscriptionInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { subscriptions } from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class SubscriptionsService {
  public constructor(private readonly db: AppDatabase) {}

  /** Détail de l'abonnement d'un salon */
  public async getBySalon(salonId: string) {
    const rows = await this.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.salonId, salonId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);
    const sub = rows[0];
    if (!sub) {
      throw AppError.notFound("SUBSCRIPTION_NOT_FOUND", "Aucun abonnement trouvé pour ce salon.");
    }
    return sub;
  }

  /** Créer un abonnement pour un salon (super admin ou gérant selon contexte) */
  public async create(
    salonId: string,
    input: CreateSubscriptionInput,
    actorUserId: string
  ) {
    const existing = await this.db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(eq(subscriptions.salonId, salonId))
      .limit(1);
    if (existing[0]) {
      throw AppError.conflict(
        "SUBSCRIPTION_EXISTS",
        "Un abonnement existe déjà pour ce salon."
      );
    }

    const insertValues: Record<string, unknown> = {
      salonId,
      planCode: input.planCode,
      status: input.status,
      amountXaf: input.amountXaf,
      paymentMethodManual: input.paymentMethodManual ?? null,
      notes: input.notes ?? null,
    };
    if (input.periodStart != null) insertValues.periodStart = input.periodStart;
    if (input.periodEnd != null) insertValues.periodEnd = input.periodEnd;

    const inserted = await this.db
      .insert(subscriptions)
      .values(insertValues as any)
      .returning();
    const created = inserted[0];
    if (!created) {
      throw AppError.internal("SUBSCRIPTION_CREATE_FAILED", "Impossible de créer l'abonnement.");
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "SUBSCRIPTION_CREATED",
      entityType: "subscription",
      entityId: created.id,
      metadata: { planCode: created.planCode, status: created.status, amountXaf: created.amountXaf },
    });

    return created;
  }

  /** Modifier un abonnement */
  public async update(
    salonId: string,
    input: UpdateSubscriptionInput,
    actorUserId: string
  ) {
    const sub = await this.getBySalon(salonId);

    const updatedRows = await this.db
      .update(subscriptions)
      .set({
        ...(input.planCode !== undefined ? { planCode: input.planCode } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.periodStart != null ? { periodStart: input.periodStart } : {}),
        ...(input.periodEnd != null ? { periodEnd: input.periodEnd } : {}),
        ...(input.amountXaf !== undefined ? { amountXaf: input.amountXaf } : {}),
        ...(input.paymentMethodManual !== undefined
          ? { paymentMethodManual: input.paymentMethodManual }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, sub.id))
      .returning();
    const updated = updatedRows[0];
    if (!updated) {
      throw AppError.internal("SUBSCRIPTION_UPDATE_FAILED", "Impossible de modifier l'abonnement.");
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "SUBSCRIPTION_UPDATED",
      entityType: "subscription",
      entityId: sub.id,
      metadata: { status: updated.status, amountXaf: updated.amountXaf },
    });

    return updated;
  }

  /** Vérifier si un salon a un abonnement actif (pas expiré, pas suspendu) */
  public async isActive(salonId: string): Promise<boolean> {
    const sub = await this.getBySalon(salonId);
    if (sub.status === "SUSPENDED" || sub.status === "CANCELLED") return false;
    if (sub.periodEnd && new Date(sub.periodEnd) < new Date()) return false;
    return true;
  }
}
