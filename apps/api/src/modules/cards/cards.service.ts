import { and, asc, desc, eq, lte, ne } from "drizzle-orm";
import {
  AppError,
  type UpdateCardConsentsInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import {
  clientPasses,
  clients,
  consents,
  loyaltyCards,
  loyaltyPrograms,
  salons,
  services,
  visits,
} from "../../db/schema";
import type { DbExecutor } from "../../services/audit.service";
import { recordAuditLog } from "../../services/audit.service";
import { randomOpaqueToken, sha256 } from "../../utils/crypto";
import { buildCardWebUrl, generateQrDataUrl } from "../../utils/qr";

export interface IssuedCardDto {
  card: typeof loyaltyCards.$inferSelect;
  publicToken: string;
  cardUrl: string;
  qrDataUrl: string;
}

export class CardsService {
  public constructor(
    private readonly db: AppDatabase,
    private readonly env: AppEnv
  ) {}

  /**
   * Émet une carte pour un client et un programme, avec un jeton long aléatoire
   * dont seul le hash SHA-256 est conservé en base. Le jeton en clair n'est
   * retourné qu'une seule fois, lors de l'émission ou de la rotation.
   */
  public async issue(
    salonId: string,
    clientId: string,
    programId: string,
    actorUserId: string
  ): Promise<IssuedCardDto> {
    return this.db.transaction(async (tx) => {
      const clientRows = await tx
        .select({ id: clients.id, status: clients.status })
        .from(clients)
        .where(and(eq(clients.id, clientId), eq(clients.salonId, salonId)))
        .limit(1)
        .for("update");
      const client = clientRows[0];
      if (!client || client.status !== "ACTIVE") {
        throw AppError.notFound("CLIENT_NOT_FOUND", "Client introuvable dans ce salon.");
      }

      const programRows = await tx
        .select({ id: loyaltyPrograms.id, isActive: loyaltyPrograms.isActive })
        .from(loyaltyPrograms)
        .where(and(eq(loyaltyPrograms.id, programId), eq(loyaltyPrograms.salonId, salonId)))
        .limit(1);
      const program = programRows[0];
      if (!program || !program.isActive) {
        throw AppError.notFound("PROGRAM_NOT_FOUND", "Programme actif introuvable dans ce salon.");
      }

      const existing = await tx
        .select({ id: loyaltyCards.id })
        .from(loyaltyCards)
        .where(and(eq(loyaltyCards.clientId, clientId), eq(loyaltyCards.programId, programId)))
        .limit(1);
      if (existing[0]) {
        throw AppError.conflict("CARD_ALREADY_EXISTS", "Une carte existe déjà pour ce client et ce programme.");
      }

      const publicToken = randomOpaqueToken(48);
      const inserted = await tx
        .insert(loyaltyCards)
        .values({
          salonId,
          clientId,
          programId,
          publicTokenHash: sha256(publicToken),
          isActive: true,
        })
        .returning();
      const card = inserted[0];
      if (!card) {
        throw AppError.internal("CARD_CREATE_FAILED", "Impossible de créer la carte.");
      }

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "CARD_ISSUED",
        entityType: "loyalty_card",
        entityId: card.id,
        metadata: { clientId, programId },
      });

      const cardUrl = buildCardWebUrl(publicToken, this.env);
      return {
        card,
        publicToken,
        cardUrl,
        qrDataUrl: await generateQrDataUrl(cardUrl),
      };
    });
  }

  /**
   * Crée automatiquement une carte active par programme actif du salon lors de l'inscription.
   * Les jetons en clair sont retournés une seule fois pour permettre le partage immédiat
   * (ex. message de bienvenue WhatsApp), puis ne sont plus jamais lisibles en base.
   */
  public async issueDefaultCardsForClient(
    executor: DbExecutor,
    salonId: string,
    clientId: string,
    actorUserId: string | null
  ): Promise<IssuedCardDto[]> {
    const programs = await executor
      .select({ id: loyaltyPrograms.id })
      .from(loyaltyPrograms)
      .where(and(eq(loyaltyPrograms.salonId, salonId), eq(loyaltyPrograms.isActive, true)));
    if (programs.length === 0) return [];

    const tokensByProgram = new Map(
      programs.map((program) => [program.id, randomOpaqueToken(48)])
    );
    const values = programs.map((program) => ({
      salonId,
      clientId,
      programId: program.id,
      publicTokenHash: sha256(tokensByProgram.get(program.id) ?? ""),
      isActive: true,
    }));
    const inserted = await executor
      .insert(loyaltyCards)
      .values(values)
      .onConflictDoNothing()
      .returning();

    if (inserted.length > 0) {
      await recordAuditLog(executor, {
        salonId,
        actorUserId,
        action: "CARD_ISSUED",
        entityType: "loyalty_card",
        metadata: { clientId, count: inserted.length, automatic: true },
      });
    }

    const result: IssuedCardDto[] = [];
    for (const row of inserted) {
      const publicToken = tokensByProgram.get(row.programId);
      if (!publicToken) continue;
      const cardUrl = buildCardWebUrl(publicToken, this.env);
      result.push({
        card: row,
        publicToken,
        cardUrl,
        qrDataUrl: await generateQrDataUrl(cardUrl),
      });
    }
    return result;
  }

  /** Utilisée par la validation de visite pour garantir l'existence d'une carte du programme. */
  public async ensureCardForClient(
    executor: DbExecutor,
    salonId: string,
    clientId: string,
    programId: string,
    actorUserId: string | null
  ): Promise<typeof loyaltyCards.$inferSelect> {
    const existing = await executor
      .select()
      .from(loyaltyCards)
      .where(and(eq(loyaltyCards.clientId, clientId), eq(loyaltyCards.programId, programId)))
      .limit(1);
    const card = existing[0];
    if (card) {
      if (!card.isActive) {
        throw AppError.conflict("CARD_REVOKED", "La carte de ce client a été révoquée.");
      }
      return card;
    }

    const publicToken = randomOpaqueToken(48);
    const inserted = await executor
      .insert(loyaltyCards)
      .values({
        salonId,
        clientId,
        programId,
        publicTokenHash: sha256(publicToken),
        isActive: true,
      })
      .returning();
    const created = inserted[0];
    if (!created) {
      throw AppError.internal("CARD_CREATE_FAILED", "Impossible de créer la carte.");
    }
    await recordAuditLog(executor, {
      salonId,
      actorUserId,
      action: "CARD_ISSUED",
      entityType: "loyalty_card",
      entityId: created.id,
      metadata: { clientId, programId, automatic: true },
    });
    return created;
  }

  public async listClientCards(salonId: string, clientId: string) {
    const rows = await this.db
      .select({ card: loyaltyCards, program: loyaltyPrograms })
      .from(loyaltyCards)
      .innerJoin(loyaltyPrograms, eq(loyaltyCards.programId, loyaltyPrograms.id))
      .where(and(eq(loyaltyCards.salonId, salonId), eq(loyaltyCards.clientId, clientId)))
      .orderBy(desc(loyaltyCards.createdAt));
    return rows.map(({ card, program }) => ({ ...card, program }));
  }

  public async getCardInSalon(salonId: string, clientId: string, cardId: string) {
    const rows = await this.db
      .select()
      .from(loyaltyCards)
      .where(
        and(
          eq(loyaltyCards.id, cardId),
          eq(loyaltyCards.salonId, salonId),
          eq(loyaltyCards.clientId, clientId)
        )
      )
      .limit(1);
    const card = rows[0];
    if (!card) {
      throw AppError.notFound("CARD_NOT_FOUND", "Carte introuvable pour ce client dans ce salon.");
    }
    return card;
  }

  public async rotateToken(
    salonId: string,
    clientId: string,
    cardId: string,
    actorUserId: string
  ): Promise<IssuedCardDto> {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(loyaltyCards)
        .where(
          and(
            eq(loyaltyCards.id, cardId),
            eq(loyaltyCards.salonId, salonId),
            eq(loyaltyCards.clientId, clientId)
          )
        )
        .limit(1)
        .for("update");
      const existing = rows[0];
      if (!existing) {
        throw AppError.notFound("CARD_NOT_FOUND", "Carte introuvable pour ce client dans ce salon.");
      }
      if (!existing.isActive) {
        throw AppError.conflict("CARD_REVOKED", "Impossible de renouveler une carte révoquée.");
      }

      const publicToken = randomOpaqueToken(48);
      const updatedRows = await tx
        .update(loyaltyCards)
        .set({
          publicTokenHash: sha256(publicToken),
          tokenRotatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(loyaltyCards.id, cardId))
        .returning();
      const card = updatedRows[0];
      if (!card) {
        throw AppError.internal("CARD_ROTATE_FAILED", "Impossible de renouveler le lien de la carte.");
      }

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "CARD_TOKEN_ROTATED",
        entityType: "loyalty_card",
        entityId: cardId,
        severity: "WARN",
        metadata: { clientId, programId: card.programId },
      });

      const cardUrl = buildCardWebUrl(publicToken, this.env);
      return { card, publicToken, cardUrl, qrDataUrl: await generateQrDataUrl(cardUrl) };
    });
  }

  public async revoke(salonId: string, clientId: string, cardId: string, actorUserId: string) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(loyaltyCards)
        .where(
          and(
            eq(loyaltyCards.id, cardId),
            eq(loyaltyCards.salonId, salonId),
            eq(loyaltyCards.clientId, clientId)
          )
        )
        .limit(1)
        .for("update");
      if (!rows[0]) {
        throw AppError.notFound("CARD_NOT_FOUND", "Carte introuvable pour ce client dans ce salon.");
      }

      const now = new Date();
      const updatedRows = await tx
        .update(loyaltyCards)
        .set({ isActive: false, tokenRevokedAt: now, updatedAt: now })
        .where(eq(loyaltyCards.id, cardId))
        .returning();
      const card = updatedRows[0];
      if (!card) {
        throw AppError.internal("CARD_REVOKE_FAILED", "Impossible de révoquer la carte.");
      }

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "CARD_REVOKED",
        entityType: "loyalty_card",
        entityId: cardId,
        severity: "SECURITY",
        metadata: { clientId, programId: card.programId },
      });
      return card;
    });
  }

  /** Résolution d'un jeton de carte par le personnel, strictement dans son salon. */
  public async lookupByTokenInSalon(salonId: string, token: string) {
    const rows = await this.db
      .select({ card: loyaltyCards, client: clients, program: loyaltyPrograms })
      .from(loyaltyCards)
      .innerJoin(clients, eq(loyaltyCards.clientId, clients.id))
      .innerJoin(loyaltyPrograms, eq(loyaltyCards.programId, loyaltyPrograms.id))
      .where(
        and(
          eq(loyaltyCards.salonId, salonId),
          eq(loyaltyCards.publicTokenHash, sha256(token)),
          eq(loyaltyCards.isActive, true)
        )
      )
      .limit(1);
    const found = rows[0];
    if (!found) {
      throw AppError.notFound("CARD_TOKEN_INVALID", "Carte introuvable ou révoquée dans ce salon.");
    }
    return found;
  }

  /** Vérification légère d'un jeton actif avant génération du QR code. */
  public async assertActiveToken(token: string): Promise<void> {
    const rows = await this.db
      .select({ id: loyaltyCards.id })
      .from(loyaltyCards)
      .innerJoin(clients, eq(loyaltyCards.clientId, clients.id))
      .where(
        and(
          eq(loyaltyCards.publicTokenHash, sha256(token)),
          eq(loyaltyCards.isActive, true),
          eq(clients.status, "ACTIVE")
        )
      )
      .limit(1);
    if (!rows[0]) {
      throw AppError.notFound("CARD_NOT_FOUND", "Carte introuvable ou révoquée.");
    }
  }

  /** Consultation publique de la carte par jeton long (sans mot de passe). */
  public async getPublicCard(token: string) {
    const rows = await this.db
      .select({
        card: loyaltyCards,
        client: clients,
        program: loyaltyPrograms,
        salonName: salons.name,
        salonAddress: salons.address,
        salonPhoneE164: salons.phoneE164,
      })
      .from(loyaltyCards)
      .innerJoin(clients, eq(loyaltyCards.clientId, clients.id))
      .innerJoin(loyaltyPrograms, eq(loyaltyCards.programId, loyaltyPrograms.id))
      .innerJoin(salons, eq(loyaltyCards.salonId, salons.id))
      .where(and(eq(loyaltyCards.publicTokenHash, sha256(token)), eq(loyaltyCards.isActive, true)))
      .limit(1);
    const found = rows[0];
    if (!found || found.client.status !== "ACTIVE") {
      throw AppError.notFound("CARD_NOT_FOUND", "Carte introuvable ou révoquée.");
    }

    // Forfaits prépayés : on marque d'abord ceux dont la date de fin est dépassée.
    await this.db
      .update(clientPasses)
      .set({ status: "EXPIRED", updatedAt: new Date() })
      .where(
        and(
          eq(clientPasses.salonId, found.card.salonId),
          eq(clientPasses.clientId, found.client.id),
          eq(clientPasses.status, "ACTIVE"),
          lte(clientPasses.expiresAt, new Date())
        )
      );

    const [consentRows, visitRows, passRows] = await Promise.all([
      this.db
        .select()
        .from(consents)
        .where(and(eq(consents.salonId, found.card.salonId), eq(consents.clientId, found.client.id)))
        .limit(1),
      this.db
        .select({
          id: visits.id,
          visitedAt: visits.visitedAt,
          amountXaf: visits.amountXaf,
          stampsAwarded: visits.stampsAwarded,
          pointsAwarded: visits.pointsAwarded,
          rewardEarned: visits.rewardEarned,
          serviceName: services.name,
        })
        .from(visits)
        .leftJoin(services, eq(visits.serviceId, services.id))
        .where(
          and(
            eq(visits.salonId, found.card.salonId),
            eq(visits.clientId, found.client.id),
            eq(visits.status, "VALIDATED")
          )
        )
        .orderBy(desc(visits.visitedAt))
        .limit(20),
      this.db
        .select({
          id: clientPasses.id,
          planName: clientPasses.planName,
          sessionLabel: clientPasses.sessionLabel,
          totalSessions: clientPasses.totalSessions,
          remainingSessions: clientPasses.remainingSessions,
          expiresAt: clientPasses.expiresAt,
          purchasedAt: clientPasses.purchasedAt,
          status: clientPasses.status,
        })
        .from(clientPasses)
        .where(
          and(
            eq(clientPasses.salonId, found.card.salonId),
            eq(clientPasses.clientId, found.client.id),
            ne(clientPasses.status, "CANCELLED")
          )
        )
        .orderBy(asc(clientPasses.expiresAt)),
    ]);

    const consent = consentRows[0];
    const cardUrl = buildCardWebUrl(token, this.env);
    const { publicTokenHash: _hiddenTokenHash, ...publicCard } = found.card;

    return {
      brandName: this.env.BRAND_NAME,
      salon: {
        name: found.salonName,
        address: found.salonAddress,
        phoneE164: found.salonPhoneE164,
      },
      client: {
        firstName: found.client.firstName,
        clientNumber: found.client.clientNumber,
      },
      program: {
        id: found.program.id,
        name: found.program.name,
        type: found.program.type,
        stampsTarget: found.program.stampsTarget,
        rewardPointsThreshold: found.program.rewardPointsThreshold,
        rewardLabel: found.program.rewardLabel,
        isActive: found.program.isActive,
      },
      card: publicCard,
      consents: {
        serviceOptIn: consent?.serviceOptIn ?? false,
        marketingOptIn: consent?.marketingOptIn ?? false,
      },
      visits: visitRows,
      passes: passRows,
      cardUrl,
      qrUrl: `/api/v1/cards/${encodeURIComponent(token)}/qr`,
    };
  }

  public async updateConsentsByToken(token: string, input: UpdateCardConsentsInput) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select({ card: loyaltyCards })
        .from(loyaltyCards)
        .where(and(eq(loyaltyCards.publicTokenHash, sha256(token)), eq(loyaltyCards.isActive, true)))
        .limit(1);
      const found = rows[0];
      if (!found) {
        throw AppError.notFound("CARD_NOT_FOUND", "Carte introuvable ou révoquée.");
      }
      const { salonId, clientId } = found.card;

      const existing = await tx
        .select()
        .from(consents)
        .where(and(eq(consents.salonId, salonId), eq(consents.clientId, clientId)))
        .limit(1)
        .for("update");
      const previous = existing[0];
      const serviceOptIn = input.serviceOptIn ?? previous?.serviceOptIn ?? false;
      const marketingOptIn = input.marketingOptIn ?? previous?.marketingOptIn ?? false;
      const now = new Date();
      const optedOutAt = !serviceOptIn && !marketingOptIn ? now : null;

      let updated;
      if (previous) {
        const updatedRows = await tx
          .update(consents)
          .set({
            serviceOptIn,
            marketingOptIn,
            serviceOptInAt: serviceOptIn ? (previous.serviceOptInAt ?? now) : null,
            marketingOptInAt: marketingOptIn ? (previous.marketingOptInAt ?? now) : null,
            optedOutAt,
            source: "CARD_LINK",
            updatedAt: now,
          })
          .where(eq(consents.id, previous.id))
          .returning();
        updated = updatedRows[0];
      } else {
        const inserted = await tx
          .insert(consents)
          .values({
            salonId,
            clientId,
            channel: "WHATSAPP",
            serviceOptIn,
            marketingOptIn,
            serviceOptInAt: serviceOptIn ? now : null,
            marketingOptInAt: marketingOptIn ? now : null,
            optedOutAt,
            source: "CARD_LINK",
          })
          .returning();
        updated = inserted[0];
      }

      await recordAuditLog(tx, {
        salonId,
        actorUserId: null,
        action: "CLIENT_CONSENT_UPDATED",
        entityType: "consent",
        entityId: updated?.id ?? null,
        metadata: { clientId, source: "CARD_LINK", serviceOptIn, marketingOptIn },
      });

      return { serviceOptIn, marketingOptIn, updatedAt: now };
    });
  }
}
