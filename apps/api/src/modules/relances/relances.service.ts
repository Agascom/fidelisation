import { and, desc, eq, sql } from "drizzle-orm";
import {
  AppError,
  type RelanceConfigInput,
  type ClientRelancePreferencesInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { appointments, clients, consents, outboxMessages, salons, visits } from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class RelancesService {
  public constructor(private readonly db: AppDatabase) {}

  /** Configuration des relances d'un salon (stockée dans settings_json) */
  public async getConfig(salonId: string) {
    const rows = await this.db
      .select({ settingsJson: salons.settingsJson })
      .from(salons)
      .where(eq(salons.id, salonId))
      .limit(1);
    const salon = rows[0];
    if (!salon) {
      throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
    }
    const settings = (salon.settingsJson as any) ?? {};
    return {
      intervalleJours: settings.relanceIntervalleJours ?? 14,
      actif: settings.relanceActif ?? true,
    };
  }

  public async updateConfig(
    salonId: string,
    input: RelanceConfigInput,
    actorUserId: string
  ) {
    const existing = await this.db
      .select({ settingsJson: salons.settingsJson })
      .from(salons)
      .where(eq(salons.id, salonId))
      .limit(1);
    const salon = existing[0];
    if (!salon) {
      throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
    }
    const settings = (salon.settingsJson as any) ?? {};
    const newSettings = {
      ...settings,
      relanceIntervalleJours: input.intervalleJours,
      relanceActif: input.actif,
    };

    const updatedRows = await this.db
      .update(salons)
      .set({ settingsJson: newSettings, updatedAt: new Date() })
      .where(eq(salons.id, salonId))
      .returning({ settingsJson: salons.settingsJson });
    const updated = updatedRows[0];
    if (!updated) {
      throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "RELANCE_CONFIG_UPDATED",
      entityType: "salon",
      entityId: salonId,
      metadata: { intervalleJours: input.intervalleJours, actif: input.actif },
    });

    const s = (updated.settingsJson as any) ?? {};
    return {
      intervalleJours: s.relanceIntervalleJours,
      actif: s.relanceActif,
    };
  }

  /** Préférences de relance d'un client (override du salon) */
  public async getClientPreferences(salonId: string, clientId: string) {
    const client = await this.db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.salonId, salonId)))
      .limit(1);
    if (!client[0]) {
      throw AppError.notFound("CLIENT_NOT_FOUND", "Client introuvable dans ce salon.");
    }
    const salonConfig = await this.getConfig(salonId);
    return {
      clientId,
      intervalleJours: salonConfig.intervalleJours,
      actif: salonConfig.actif,
    };
  }

  public async updateClientPreferences(
    salonId: string,
    clientId: string,
    input: ClientRelancePreferencesInput,
    actorUserId: string
  ) {
    const client = await this.db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.salonId, salonId)))
      .limit(1);
    if (!client[0]) {
      throw AppError.notFound("CLIENT_NOT_FOUND", "Client introuvable dans ce salon.");
    }

    // Pour la v1, on stocke l'override au niveau salon (préférences client dédiées en v2)
    if (input.intervalleJoursOverride !== undefined || input.actif !== undefined) {
      const existing = await this.db
        .select({ settingsJson: salons.settingsJson })
        .from(salons)
        .where(eq(salons.id, salonId))
        .limit(1);
      const s = existing[0];
      const settings = (s?.settingsJson as any) ?? {};
      const newSettings = {
        ...settings,
        ...(input.intervalleJoursOverride !== undefined
          ? { relanceIntervalleJours: input.intervalleJoursOverride }
          : {}),
        ...(input.actif !== undefined ? { relanceActif: input.actif } : {}),
      };
      await this.db
        .update(salons)
        .set({ settingsJson: newSettings, updatedAt: new Date() })
        .where(eq(salons.id, salonId));
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "CLIENT_RELANCE_PREFERENCES_UPDATED",
      entityType: "client",
      entityId: clientId,
      metadata: input,
    });

    return { clientId, intervalleJours: input.intervalleJoursOverride, actif: input.actif };
  }

  /**
   * Calcule quels clients doivent recevoir une relance aujourd'hui.
   * Appelé par le job cron /internal/cron/relances.
   */
  public async clientsARelancer(salonId: string) {
    const salonConfig = await this.getConfig(salonId);
    if (!salonConfig.actif) return [];

    const now = new Date();

    const clientsWithLastVisit = await this.db
      .select({
        clientId: clients.id,
        phoneE164: clients.phoneE164,
        firstName: clients.firstName,
        lastVisitAt: visits.visitedAt,
      })
      .from(clients)
      .leftJoin(
        visits,
        and(
          eq(visits.clientId, clients.id),
          eq(visits.salonId, salonId),
          eq(visits.status, "VALIDATED")
        )
      )
      .where(
        and(
          eq(clients.salonId, salonId),
          eq(clients.status, "ACTIVE")
        )
      );

    const aRelancer = [];
    for (const c of clientsWithLastVisit) {
      if (!c.phoneE164 || !c.lastVisitAt) continue;

      const consent = await this.db
        .select({ serviceOptIn: consents.serviceOptIn, optedOutAt: consents.optedOutAt })
        .from(consents)
        .where(
          and(
            eq(consents.clientId, c.clientId),
            eq(consents.salonId, salonId),
            eq(consents.channel, "WHATSAPP")
          )
        )
        .limit(1);
      if (!consent[0] || !consent[0].serviceOptIn || consent[0].optedOutAt !== null) continue;

      const intervalleJours = salonConfig.intervalleJours;
      const lastVisit = new Date(c.lastVisitAt);
      const daysSince = Math.floor((now.getTime() - lastVisit.getTime()) / (1000 * 60 * 60 * 24));

      if (daysSince < intervalleJours) continue;

      // Aucun RDV programmé pour ce client
      const existingAppt = await this.db
        .select({ id: appointments.id })
        .from(appointments)
        .where(
          and(
            eq(appointments.clientId, c.clientId),
            eq(appointments.salonId, salonId),
            eq(appointments.status, "BOOKED")
          )
        )
        .limit(1);
      if (existingAppt[0]) continue;

      // Déjà un message outbox récent pour ce client (éviter le spam)
      const existingOutbox = await this.db
        .select({ id: outboxMessages.id })
        .from(outboxMessages)
        .where(
          and(
            eq(outboxMessages.clientId, c.clientId),
            eq(outboxMessages.salonId, salonId),
            eq(outboxMessages.category, "SERVICE"),
            sql`${outboxMessages.createdAt} >= now() - interval '7 days'`
          )
        )
        .limit(1);
      if (existingOutbox[0]) continue;

      aRelancer.push({
        clientId: c.clientId,
        phoneE164: c.phoneE164,
        firstName: c.firstName,
        joursDepuisDerniereVisite: daysSince,
        intervalleJours,
      });
    }

    return aRelancer;
  }
}
