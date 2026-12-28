import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  AppError,
  type CreateCampaignInput,
  type CampaignListQuery,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import {
  campaigns,
  clients,
  consents,
  messageTemplates,
  outboxMessages,
} from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class CampaignsService {
  public constructor(private readonly db: AppDatabase) {}

  public async list(salonId: string, query: CampaignListQuery) {
    const offset = (query.page - 1) * query.limit;
    const conditions = [eq(campaigns.salonId, salonId)];
    if (query.status) conditions.push(eq(campaigns.status, query.status));
    const whereClause = and(...conditions);

    const [rows, countRows] = await Promise.all([
      this.db
        .select()
        .from(campaigns)
        .where(whereClause)
        .orderBy(desc(campaigns.createdAt))
        .limit(query.limit)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(campaigns)
        .where(whereClause),
    ]);

    return {
      data: rows,
      pagination: { page: query.page, limit: query.limit, total: countRows[0]?.count ?? 0 },
    };
  }

  public async create(salonId: string, input: CreateCampaignInput, actorUserId: string) {
    const inserted = await this.db
      .insert(campaigns)
      .values({
        salonId,
        name: input.name,
        type: input.type,
        bodyFr: input.bodyFr,
        status: "DRAFT",
        scheduledAt: input.scheduledAt ?? null,
      })
      .returning();
    const created = inserted[0];
    if (!created) {
      throw AppError.internal("CAMPAIGN_CREATE_FAILED", "Impossible de créer la campagne.");
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "CAMPAIGN_CREATED",
      entityType: "campaign",
      entityId: created.id,
      metadata: { name: created.name, type: created.type },
    });

    return created;
  }

  public async confirm(salonId: string, campaignId: string, actorUserId: string) {
    const rows = await this.db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.salonId, salonId)))
      .limit(1);
    const campaign = rows[0];
    if (!campaign) {
      throw AppError.notFound("CAMPAIGN_NOT_FOUND", "Campagne introuvable dans ce salon.");
    }
    if (campaign.status !== "DRAFT") {
      throw AppError.conflict("CAMPAIGN_NOT_DRAFT", "Seule une campagne en brouillon peut être confirmée.");
    }

    const now = new Date();
    const updatedRows = await this.db
      .update(campaigns)
      .set({ status: "PREVIEW", confirmedAt: now, updatedAt: now })
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.salonId, salonId)))
      .returning();
    const updated = updatedRows[0];

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "CAMPAIGN_CONFIRMED",
      entityType: "campaign",
      entityId: campaignId,
      metadata: { name: campaign.name },
    });

    return updated;
  }

  /**
   * Exécute une campagne PREVIEW/RUNNING : écrit un message outbox par client cible.
   * Respecte les consentements (service_opt_in / marketing_opt_in) et le STOP.
   * Idempotente : utilise une clé de dédoublonnage par campagne + client.
   */
  public async execute(
    salonId: string,
    campaignId: string,
    actorUserId: string
  ): Promise<{ queued: number }> {
    const campaignRows = await this.db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.salonId, salonId)))
      .limit(1);
    const campaign = campaignRows[0];
    if (!campaign) {
      throw AppError.notFound("CAMPAIGN_NOT_FOUND", "Campagne introuvable dans ce salon.");
    }
    if (campaign.status !== "PREVIEW" && campaign.status !== "RUNNING") {
      throw AppError.conflict(
        "CAMPAIGN_NOT_READY",
        "La campagne doit être en prévisualisation ou en cours pour être exécutée."
      );
    }

    // Déterminer la catégorie pour le filtrage des consentements
    const category = campaign.type === "MARKETING" ? "marketingOptIn" : "serviceOptIn";

    // Récupérer les clients actifs ayant donné leur consentement pour cette catégorie
    // et ne pas s'être désinscrit (optedOutAt null)
    const targetClients = await this.db
      .select({
        clientId: clients.id,
        phoneE164: clients.phoneE164,
      })
      .from(clients)
      .leftJoin(consents, and(
        eq(consents.clientId, clients.id),
        eq(consents.salonId, salonId),
        eq(consents.channel, "WHATSAPP")
      ))
      .where(
        and(
          eq(clients.salonId, salonId),
          eq(clients.status, "ACTIVE"),
          category === "serviceOptIn"
            ? eq(consents.serviceOptIn, true)
            : eq(consents.marketingOptIn, true),
          isNull(consents.optedOutAt)
        )
      );

    let queued = 0;
    const now = new Date();
    for (const client of targetClients) {
      const dedupeKey = `campaign:${campaignId}:client:${client.clientId}`;
      const existing = await this.db
        .select({ id: outboxMessages.id })
        .from(outboxMessages)
        .where(
          and(
            eq(outboxMessages.salonId, salonId),
            eq(outboxMessages.dedupeKey, dedupeKey)
          )
        )
        .limit(1);
      if (existing[0]) continue;

      await this.db
        .insert(outboxMessages)
        .values({
          salonId,
          campaignId: campaign.id,
          clientId: client.clientId,
          toPhoneE164: client.phoneE164,
          channel: "WHATSAPP",
          category: campaign.type,
          templateCode: null,
          bodyText: campaign.bodyFr,
          status: "PENDING",
          nextAttemptAt: now,
        });
      queued += 1;
    }

    await this.db
      .update(campaigns)
      .set({ status: "RUNNING", updatedAt: now })
      .where(eq(campaigns.id, campaignId));

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "CAMPAIGN_EXECUTED",
      entityType: "campaign",
      entityId: campaignId,
      metadata: { queued, category: campaign.type },
    });

    return { queued };
  }
}
