import { createHash } from "node:crypto";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  AppError,
  type CreateClientInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { clients, consents, referrals } from "../../db/schema";
import { randomReferralCode } from "../../utils/crypto";
import { recordAuditLog } from "../../services/audit.service";
import { CardsService } from "../cards/cards.service";
import type { IssuedCardDto } from "../cards/cards.service";

export class ClientsService {
  public constructor(
    private readonly db: AppDatabase,
    private readonly cardsService?: CardsService
  ) {}

  /**
   * Création d'un client strictement rattaché au salon de contexte serveur.
   * Tout salonId fourni dans le corps est rejeté par le schéma Zod strict (.strict()).
   */
  public async create(salonId: string, input: CreateClientInput, actorUserId: string) {
    return this.db.transaction(async (tx) => {
      // Verrou sur la ligne du salon pour garantir une numérotation séquentielle sans doublon
      await tx.execute(sql`SELECT id FROM salons WHERE id = ${salonId}::uuid FOR UPDATE`);

      const existingPhone = await tx
        .select({ id: clients.id })
        .from(clients)
        .where(and(eq(clients.salonId, salonId), eq(clients.phoneE164, input.phone)))
        .limit(1);

      if (existingPhone[0]) {
        throw AppError.conflict("CLIENT_PHONE_EXISTS", "Un client avec ce numéro existe déjà dans ce salon.");
      }

      const maxNumberRows = await tx
        .select({ maxNumber: sql<number>`COALESCE(MAX(${clients.clientNumber}), 0)::int` })
        .from(clients)
        .where(eq(clients.salonId, salonId));
      const clientNumber = (maxNumberRows[0]?.maxNumber ?? 0) + 1;

      let referrerClientId: string | null = null;
      if (input.referralCodeUsed) {
        const code = input.referralCodeUsed.toUpperCase();
        const referrerRows = await tx
          .select({ id: clients.id })
          .from(clients)
          .where(
            and(
              eq(clients.salonId, salonId),
              eq(clients.referralCode, code),
              eq(clients.status, "ACTIVE")
            )
          )
          .limit(1);
        const referrer = referrerRows[0];
        if (!referrer) {
          throw AppError.badRequest(
            "INVALID_REFERRAL_CODE",
            "Code de parrainage introuvable pour ce salon."
          );
        }
        referrerClientId = referrer.id;
      }

      let referralCode = randomReferralCode(10);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const collision = await tx
          .select({ id: clients.id })
          .from(clients)
          .where(and(eq(clients.salonId, salonId), eq(clients.referralCode, referralCode)))
          .limit(1);
        if (!collision[0]) break;
        referralCode = randomReferralCode(10);
      }

      const inserted = await tx
        .insert(clients)
        .values({
          salonId,
          clientNumber,
          firstName: input.firstName,
          lastName: input.lastName ?? null,
          phoneE164: input.phone,
          referralCode,
          referredByClientId: referrerClientId,
          status: "ACTIVE",
        })
        .returning();

      const client = inserted[0];
      if (!client) {
        throw AppError.internal("CLIENT_CREATE_FAILED", "Impossible de créer le client.");
      }

      await tx.insert(consents).values({
        salonId,
        clientId: client.id,
        channel: "WHATSAPP",
        serviceOptIn: input.consentService,
        marketingOptIn: input.consentMarketing,
        marketingOptInAt: input.consentMarketing ? new Date() : null,
        serviceOptInAt: input.consentService ? new Date() : null,
        optedOutAt: !input.consentService ? new Date() : null,
        source: "STAFF",
      });

      if (referrerClientId) {
        await tx.insert(referrals).values({
          salonId,
          referrerClientId,
          referredClientId: client.id,
          status: "PENDING",
        });
      }

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "CLIENT_CREATED",
        entityType: "client",
        entityId: client.id,
        metadata: { clientNumber: client.clientNumber, hasReferrer: Boolean(referrerClientId) },
      });

      const cards: IssuedCardDto[] = this.cardsService
        ? await this.cardsService.issueDefaultCardsForClient(tx, salonId, client.id, actorUserId)
        : [];

      return { client, cards };
    });
  }

  public async list(params: { salonId: string; search?: string; page: number; limit: number }) {
    const { salonId, search, page, limit } = params;
    const offset = (page - 1) * limit;
    const conditions = [eq(clients.salonId, salonId), eq(clients.status, "ACTIVE")];
    if (search) {
      const searchClause = or(
        ilike(clients.firstName, `%${search}%`),
        ilike(clients.lastName, `%${search}%`),
        ilike(clients.phoneE164, `%${search}%`)
      );
      if (searchClause) conditions.push(searchClause);
    }
    const whereClause = and(...conditions);

    const rows = await this.db
      .select()
      .from(clients)
      .where(whereClause)
      .orderBy(desc(clients.createdAt))
      .limit(limit)
      .offset(offset);

    const countRows = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(clients)
      .where(whereClause);

    return {
      data: rows,
      pagination: { page, limit, total: countRows[0]?.count ?? 0 },
    };
  }

  public async getByIdInSalon(salonId: string, clientId: string) {
    // Double filtre obligatoire : id + salon_id du contexte authentifié (jamais id seul)
    const rows = await this.db
      .select()
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.salonId, salonId)))
      .limit(1);

    const client = rows[0];
    if (!client) {
      throw AppError.notFound("CLIENT_NOT_FOUND", "Client introuvable dans ce salon.");
    }
    return client;
  }

  public async exportClientData(salonId: string, clientId: string, actorUserId: string) {
    const client = await this.getByIdInSalon(salonId, clientId);
    const consentRows = await this.db
      .select()
      .from(consents)
      .where(and(eq(consents.salonId, salonId), eq(consents.clientId, client.id)));

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "CLIENT_DATA_EXPORTED",
      entityType: "client",
      entityId: client.id,
    });

    return {
      exportedAt: new Date().toISOString(),
      client,
      consents: consentRows,
    };
  }

  /**
   * Droit à l'effacement (section 10) : anonymisation irréversible des données personnelles.
   * Préserve l'intégrité référentielle (visites, statistiques, parrainages) tout en supprimant
   * nom, prénom, téléphone et consentements. Le numéro réel peut ensuite être réinscrit.
   * Utilise l'indicatif fictif non attribué "+999" (UIT) pour éviter tout envoi accidentel.
   */
  public async anonymizeClient(salonId: string, clientId: string, actorUserId: string) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(clients)
        .where(and(eq(clients.id, clientId), eq(clients.salonId, salonId)))
        .limit(1)
        .for("update");

      const client = rows[0];
      if (!client) {
        throw AppError.notFound("CLIENT_NOT_FOUND", "Client introuvable dans ce salon.");
      }

      if (client.status === "ANONYMIZED" || client.anonymizedAt !== null) {
        throw AppError.conflict("CLIENT_ALREADY_ANONYMIZED", "Les données de ce client sont déjà anonymisées.");
      }

      const now = new Date();
      const placeholderDigits = createHash("sha256")
        .update(`${client.id}:${now.toISOString()}`)
        .digest("hex")
        .replace(/\D/g, "")
        .padEnd(12, "0")
        .slice(0, 11);
      const placeholderPhone = `+999${placeholderDigits}`;

      const updatedRows = await tx
        .update(clients)
        .set({
          firstName: "Compte supprimé",
          lastName: null,
          phoneE164: placeholderPhone,
          referredByClientId: null,
          status: "ANONYMIZED",
          anonymizedAt: now,
          updatedAt: now,
        })
        .where(and(eq(clients.id, clientId), eq(clients.salonId, salonId)))
        .returning();

      await tx
        .update(consents)
        .set({
          serviceOptIn: false,
          marketingOptIn: false,
          optedOutAt: now,
          source: "ANONYMIZATION",
          updatedAt: now,
        })
        .where(and(eq(consents.salonId, salonId), eq(consents.clientId, clientId)));

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "CLIENT_ANONYMIZED",
        entityType: "client",
        entityId: clientId,
        severity: "SECURITY",
      });

      const updated = updatedRows[0];
      if (!updated) {
        throw AppError.internal("CLIENT_ANONYMIZE_FAILED", "Impossible d'anonymiser le client.");
      }
      return updated;
    });
  }
}
