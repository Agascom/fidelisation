import { and, desc, eq, sql } from "drizzle-orm";
import {
  AppError,
  type IaConfirmationConfigInput,
  type IaMessageSendInput,
  type IaReponseClientInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import {
  appointments,
  clients,
  consents,
  iaConversations,
  messageTemplates,
  outboxMessages,
  salons,
} from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class IaConfirmationService {
  public constructor(private readonly db: AppDatabase) {}

  /** Configuration IA confirmation d'un salon (stockée dans settings_json) */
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
    return { actif: settings.iaConfirmationActif ?? false };
  }

  public async updateConfig(
    salonId: string,
    input: IaConfirmationConfigInput,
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
      iaConfirmationActif: input.actif,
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
      action: "IA_CONFIRMATION_CONFIG_UPDATED",
      entityType: "salon",
      entityId: salonId,
      metadata: { actif: input.actif },
    });

    const s = (updated.settingsJson as any) ?? {};
    return { actif: s.iaConfirmationActif };
  }

  /**
   * Génère et envoie un message de confirmation de rendez-vous via WhatsApp.
   * Écrit dans outbox_messages pour que le worker le traite.
   * Crée une conversation IA pour suivre la réponse.
   */
  public async sendConfirmation(input: IaMessageSendInput, actorUserId: string) {
    // Vérifier salon et client
    const client = await this.db
      .select({ id: clients.id, phoneE164: clients.phoneE164, firstName: clients.firstName })
      .from(clients)
      .where(and(eq(clients.id, input.clientId), eq(clients.salonId, input.salonId)))
      .limit(1);
    if (!client[0]) {
      throw AppError.notFound("CLIENT_NOT_FOUND", "Client introuvable dans ce salon.");
    }

    let appointment = null;
    if (input.appointmentId) {
      const apptRows = await this.db
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.id, input.appointmentId),
            eq(appointments.salonId, input.salonId),
            eq(appointments.clientId, input.clientId)
          )
        )
        .limit(1);
      appointment = apptRows[0];
      if (!appointment) {
        throw AppError.notFound("APPOINTMENT_NOT_FOUND", "Rendez-vous introuvable.");
      }
    }

    // Consentement service requis
    const consent = await this.db
      .select({ serviceOptIn: consents.serviceOptIn, optedOutAt: consents.optedOutAt })
      .from(consents)
      .where(
        and(
          eq(consents.clientId, input.clientId),
          eq(consents.salonId, input.salonId),
          eq(consents.channel, "WHATSAPP")
        )
      )
      .limit(1);
    if (!consent[0] || !consent[0].serviceOptIn || consent[0].optedOutAt !== null) {
      throw AppError.forbidden("CONSENT_SERVICE_REQUIRED", "Le client n'a pas consenti aux messages de service.");
    }

    // Créer la conversation IA
    const now = new Date();
    const conversation = await this.db
      .insert(iaConversations)
      .values({
        salonId: input.salonId,
        clientId: input.clientId,
        appointmentId: input.appointmentId ?? null,
        messagesJson: [],
        status: "en_cours",
        confirmation: null,
      })
      .returning();
    const conv = conversation[0];
    if (!conv) {
      throw AppError.internal("IA_CONVERSATION_CREATE_FAILED", "Impossible de créer la conversation IA.");
    }

    // Générer le message de confirmation
    const prenom = client[0].firstName || "client";
    const rdvInfo = appointment
      ? ` le ${new Date(appointment.startsAt).toLocaleDateString("fr-FR")} à ${new Date(appointment.startsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
      : "";
    const message = input.message || `Bonjour ${prenom}, voulez-vous confirmer votre rendez-vous${rdvInfo} ? Répondez OUI, NON ou REPORTER.`;

    // Écrire dans outbox pour envoi par le worker WhatsApp
    await this.db.insert(outboxMessages).values({
      salonId: input.salonId,
      clientId: input.clientId,
      toPhoneE164: input.telephone ?? client[0].phoneE164,
      channel: "WHATSAPP",
      category: "SERVICE",
      templateCode: "IA_CONFIRMATION",
      bodyText: message,
      status: "PENDING",
      nextAttemptAt: now,
    });

    await recordAuditLog(this.db, {
      salonId: input.salonId,
      actorUserId,
      action: "IA_CONFIRMATION_SENT",
      entityType: "ia_conversation",
      entityId: conv.id,
      metadata: { clientId: input.clientId, appointmentId: input.appointmentId },
    });

    return {
      conversationId: conv.id,
      message,
      statut: "envoye",
    };
  }

  /** Traite une réponse client (appelée par webhook WhatsApp ou manuellement) */
  public async traiterReponse(input: IaReponseClientInput, actorUserId: string | null) {
    const conversation = await this.db
      .select()
      .from(iaConversations)
      .where(eq(iaConversations.id, input.conversationId))
      .limit(1);
    const conv = conversation[0];
    if (!conv) {
      throw AppError.notFound("CONVERSATION_NOT_FOUND", "Conversation IA introuvable.");
    }
    if (conv.status !== "en_cours") {
      throw AppError.conflict("CONVERSATION_DEJA_TRAITEE", "Cette conversation a déjà été traitée.");
    }

    const reponse = input.reponse.trim().toLowerCase();
    let confirmation: string | null = null;
    let nouveauStatus = "en_cours";

    // Analyse simple de l'intention (mots-clés)
    const motsPositifs = ["oui", "oui.", "oui!", "confirme", "confirmé", "je viens", "c'est bon", "ok", "d'accord"];
    const motsNegatifs = ["non", "non.", "non!", "annule", "annulé", "je ne viens pas", "annulation"];
    const motsReporter = ["reporter", "déplacer", "autre jour", "plus tard", "reporte"];

    if (motsPositifs.some((m) => reponse.includes(m))) {
      confirmation = "confirmee";
      nouveauStatus = "confirmee";
    } else if (motsNegatifs.some((m) => reponse.includes(m))) {
      confirmation = "annulee";
      nouveauStatus = "annulee";
    } else if (motsReporter.some((m) => reponse.includes(m))) {
      confirmation = "reporter";
      nouveauStatus = "en_attente_report";
    } else {
      confirmation = "non_reconnue";
      nouveauStatus = "en_cours";
    }

    // Mettre à jour les messages de la conversation
    const messages = (conv.messagesJson as unknown[]) ?? [];
    messages.push({ role: "client", contenu: input.reponse, date: new Date().toISOString() });
    messages.push({ role: "systeme", contenu: `Interprétation IA : ${confirmation}`, date: new Date().toISOString() });

    const updatedRows = await this.db
      .update(iaConversations)
      .set({
        messagesJson: messages,
        status: nouveauStatus,
        confirmation,
        updatedAt: new Date(),
      })
      .where(eq(iaConversations.id, input.conversationId))
      .returning();
    const updated = updatedRows[0];
    if (!updated) {
      throw AppError.internal("IA_CONVERSATION_UPDATE_FAILED", "Impossible de mettre à jour la conversation.");
    }

    // Si confirmé ou annulé, mettre à jour le rendez-vous
    if (conv.appointmentId && (nouveauStatus === "confirmee" || nouveauStatus === "annulee")) {
      const newApptStatus = nouveauStatus === "confirmee" ? "CONFIRMED" : "CANCELLED";
      await this.db
        .update(appointments)
        .set({ status: newApptStatus, updatedAt: new Date() })
        .where(eq(appointments.id, conv.appointmentId));
    }

    await recordAuditLog(this.db, {
      salonId: conv.salonId,
      actorUserId,
      action: "IA_CONFIRMATION_REPONSE_TRAITEE",
      entityType: "ia_conversation",
      entityId: input.conversationId,
      metadata: { reponse: input.reponse, confirmation, nouveauStatus },
    });

    return {
      conversationId: input.conversationId,
      statut: nouveauStatus,
      confirmation,
      messageInterprete: confirmation === "non_reconnue"
        ? "Je n'ai pas compris votre réponse. Répondez OUI, NON ou REPORTER."
        : confirmation === "confirmee"
        ? "Merci ! Votre rendez-vous est confirmé."
        : confirmation === "annulee"
        ? "Votre rendez-vous a été annulé."
        : "Votre demande de report a été notée. Nous vous contacterons pour fixer un nouveau créneau.",
    };
  }

  /** Historique des conversations IA d'un salon */
  public async listConversations(salonId: string, clientId?: string) {
    const conditions = [eq(iaConversations.salonId, salonId)];
    if (clientId) conditions.push(eq(iaConversations.clientId, clientId));
    return this.db
      .select()
      .from(iaConversations)
      .where(and(...conditions))
      .orderBy(desc(iaConversations.updatedAt));
  }
}
