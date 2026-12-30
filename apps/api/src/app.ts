import "./types/express-augmentation";
import express, { type Express, type Request, type Response } from "express";
import cors from "cors";
import type { Pool } from "pg";
import type { AppDatabase } from "./config/db";
import { getCorsOrigins, type AppEnv } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { createCronSecretMiddleware, createHmacAuthMiddleware } from "./middleware/internal-auth";
import { requestIdMiddleware, requestLoggerMiddleware } from "./middleware/request-id";
import { createAuthRouter } from "./modules/auth/auth.routes";
import { createAdminSalonsRouter, createSalonScopedRouter } from "./modules/salons/salons.routes";
import { createClientsRouter } from "./modules/clients/clients.routes";
import { createMembershipsRouter } from "./modules/memberships/memberships.routes";
import { createProgramsRouter } from "./modules/programs/programs.routes";
import { createCatalogServicesRouter } from "./modules/catalog/services.routes";
import { createClientCardsRouter } from "./modules/cards/cards.routes";
import { createStaffCardLookupRouter } from "./modules/cards/cards.routes";
import { createPublicCardsRouter } from "./modules/cards/cards.routes";
import { createVisitsRouter } from "./modules/visits/visits.routes";
import {
  createClientPassesRouter,
  createPassPlansRouter,
  createSalonPassesRouter,
} from "./modules/passes/passes.routes";
import { createReferralsRouter } from "./modules/referrals/referrals.routes";
import { createRedemptionsRouter } from "./modules/redemptions/redemptions.routes";
import { createRelancesRouter } from "./modules/relances/relances.routes";
import { createIaConfirmationRouter } from "./modules/ia-confirmation/ia.routes";
import { createSubscriptionsRouter } from "./modules/subscriptions/subscriptions.routes";
import { createStatsRouter } from "./modules/stats/stats.routes";
import { createAppointmentsRouter } from "./modules/appointments/appointments.routes";
import { createCampaignsRouter } from "./modules/campaigns/campaigns.routes";
import { createAdminStatsRouter } from "./modules/admin-stats/admin-stats.routes";
import { createHealthRouter } from "./modules/health/health.routes";
import { createOpenApiDocument } from "./openapi/openapi";
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import {
  clientPasses,
  clients,
  consents,
  messageTemplates,
  outboxMessages,
  visits,
  appointments,
  services,
  campaigns,
  salons,
  iaConversations,
} from "./db/schema";

export interface CreateAppDeps {
  db: AppDatabase;
  pool: Pool;
  env: AppEnv;
}

export function createApp({ db, pool, env }: CreateAppDeps): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(requestIdMiddleware);
  app.use(requestLoggerMiddleware);

  const allowedOrigins = getCorsOrigins(env);
  const localOriginPattern = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
  const localHostPattern = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

  app.use(
    cors((req, callback) => {
      const origin = req.header("Origin");
      // En développement local, l'API est appelée via localhost : on accepte
      // alors les origines localhost (Vite, preview) même si CORS_ORIGINS
      // ne contient que les domaines de production.
      const localDevOrigin = Boolean(
        origin && localOriginPattern.test(origin) && localHostPattern.test(req.headers.host ?? "")
      );
      const allowed = !origin || allowedOrigins.includes(origin) || localDevOrigin;
      callback(null, {
        origin: allowed ? (origin ?? true) : false,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: [
          "Content-Type",
          "Authorization",
          "X-Request-Id",
          "X-Cron-Secret",
          "X-Internal-Timestamp",
          "X-Internal-Signature",
          "X-Device-Name",
        ],
        maxAge: 600,
      });
    })
  );

  app.use(
    express.json({
      limit: "256kb",
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString("utf8");
      },
    })
  );

  app.get("/", (_req: Request, res: Response) => {
    res.status(200).json({
      name: env.BRAND_NAME,
      version: "0.1.0",
      documentation: "/openapi.json",
    });
  });

  app.get("/openapi.json", (_req: Request, res: Response) => {
    res.status(200).json(createOpenApiDocument(env));
  });

  app.get("/docs", (_req: Request, res: Response) => {
    res.status(200).type("html").send(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${env.BRAND_NAME} - Documentation API</title>
</head>
<body>
  <div id="redoc-container"></div>
  <p style="font-family:sans-serif;padding:12px"><a href="/openapi.json">Télécharger le document OpenAPI 3.1 (JSON)</a></p>
  <script src="https://cdn.redoc.ly/redoc/latest/bundles/redoc.standalone.js"></script>
  <script>
    if (window.Redoc) {
      Redoc.init('/openapi.json', {}, document.getElementById('redoc-container'));
    }
  </script>
</body>
</html>`);
  });

  app.use("/health", createHealthRouter(pool, env));

  // --- Routes internes cron : jobs réels (Phase 5) ---
  const internalCronRouter = express.Router();
  internalCronRouter.use(createCronSecretMiddleware(env.CRON_SECRET));

  // 1. Relances d'inactivité : pour chaque salon, si la dernière visite +
  //    intervalle configuré est atteinte et qu'aucun RDV n'est prévu,
  //    écrire un message outbox de relance.
  internalCronRouter.post("/relances", async (_req, res) => {
    try {
      const now = new Date();

      // Salons avec relances activées (config dans settings_json)
      const allSalons = await db
        .select({ id: salons.id, settingsJson: salons.settingsJson })
        .from(salons)
        .where(eq(salons.status, "ACTIVE"));

      const salonsWithRelance = [];
      for (const s of allSalons) {
        const settings = (s.settingsJson as any) ?? {};
        if (settings.relanceActif !== false) {
          salonsWithRelance.push({
            salonId: s.id,
            intervalleJours: settings.relanceIntervalleJours ?? 14,
          });
        }
      }

      let queued = 0;
      for (const s of salonsWithRelance) {
        const salonId = s.salonId;
        const intervalleJours = s.intervalleJours ?? 14;

        // Clients actifs avec dernière visite, sans RDV à venir
        const clientsToRelance = await db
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
          )
          .limit(50);

        for (const c of clientsToRelance) {
          if (!c.phoneE164 || !c.lastVisitAt) continue;

          const consentRow = await db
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
          const consent = consentRow[0];
          if (!consent || !consent.serviceOptIn || consent.optedOutAt !== null) continue;

          const lastVisit = new Date(c.lastVisitAt);
          const daysSince = Math.floor((now.getTime() - lastVisit.getTime()) / (1000 * 60 * 60 * 24));
          if (daysSince < intervalleJours) continue;

          // Aucun RDV programmé pour ce client
          const existingAppt = await db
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
          const existingOutbox = await db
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

          const template = await db
            .select({ bodyFr: messageTemplates.bodyFr })
            .from(messageTemplates)
            .where(
              and(
                eq(messageTemplates.salonId, salonId),
                eq(messageTemplates.code, "REACTIVATION"),
                eq(messageTemplates.isActive, true)
              )
            )
            .limit(1);
          const body = template[0]
            ? template[0].bodyFr.replace("{{prenom}}", c.firstName || "client").replace("{{salon}}", "votre salon").replace("{{lien_carte}}", "")
            : "Cela fait un moment ! Votre équipe vous attend.";

          await db
            .insert(outboxMessages)
            .values({
              salonId,
              clientId: c.clientId,
              toPhoneE164: c.phoneE164,
              channel: "WHATSAPP",
              category: "SERVICE",
              templateCode: "REACTIVATION",
              bodyText: body,
              status: "PENDING",
              nextAttemptAt: now,
            });
          queued += 1;
        }
      }

      res.status(200).json({ queued, job: "relances" });
    } catch (err) {
      res.status(500).json({
        error: { code: "CRON_JOB_FAILED", message: "Échec du job relances." },
      });
    }
  });

  // 2. Rappels de rendez-vous : RDV SCHEDULED pour demain, envoyer un rappel.
  internalCronRouter.post("/rappels-rdv", async (_req, res) => {
    try {
      const now = new Date();
      const tomorrowStart = new Date(now);
      tomorrowStart.setHours(0, 0, 0, 0);
      tomorrowStart.setDate(tomorrowStart.getDate() + 1);
      const tomorrowEnd = new Date(tomorrowStart);
      tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);

      const rdvs = await db
        .select({
          appointmentId: appointments.id,
          clientId: appointments.clientId,
          salonId: appointments.salonId,
          startsAt: appointments.startsAt,
          clientPhone: clients.phoneE164,
          clientFirstName: clients.firstName,
          serviceName: services.name,
        })
        .from(appointments)
        .innerJoin(clients, eq(clients.id, appointments.clientId))
        .leftJoin(services, eq(services.id, appointments.serviceId))
        .where(
          and(
            eq(appointments.status, "BOOKED"),
            sql`${appointments.startsAt} >= ${tomorrowStart}`,
            sql`${appointments.startsAt} < ${tomorrowEnd}`
          )
        );

      let queued = 0;
      for (const rdv of rdvs) {
        const dedupeKey = `rdv-reminder:${rdv.appointmentId}`;
        const existing = await db
          .select({ id: outboxMessages.id })
          .from(outboxMessages)
          .where(
            and(eq(outboxMessages.dedupeKey, dedupeKey))
          )
          .limit(1);
        if (existing[0]) continue;

        const body = `Rappel : vous avez un rendez-vous demain ${new Date(rdv.startsAt).toLocaleDateString("fr-FR")} ${rdv.serviceName ? "pour " + rdv.serviceName : ""}. À bientôt !`;

        await db
          .insert(outboxMessages)
          .values({
            salonId: rdv.salonId,
            clientId: rdv.clientId,
            toPhoneE164: rdv.clientPhone,
            channel: "WHATSAPP",
            category: "SERVICE",
            templateCode: "APPOINTMENT_REMINDER",
            bodyText: body,
            status: "PENDING",
            dedupeKey,
            nextAttemptAt: now,
          });
        queued += 1;
      }

      res.status(200).json({ queued, job: "rappels-rdv" });
    } catch (err) {
      res.status(500).json({
        error: { code: "CRON_JOB_FAILED", message: "Échec du job rappels-rdv." },
      });
    }
  });

  // 3. Campagnes : exécuter les campagnes PREVIEW/RUNNING dont scheduledAt est passé.
  internalCronRouter.post("/campagnes", async (_req, res) => {
    try {
      const now = new Date();
      const campaignsToRun = await db
        .select({ id: campaigns.id, salonId: campaigns.salonId })
        .from(campaigns)
        .where(
          and(
            sql`${campaigns.status} IN ('PREVIEW', 'RUNNING')`,
            sql`${campaigns.scheduledAt} <= ${now}`
          )
        );

      let totalQueued = 0;
      for (const c of campaignsToRun) {
        // Appeler la logique d'exécution de campagne (dupliquée ici pour éviter une dépendance circulaire)
        const campaignRows = await db
          .select()
          .from(campaigns)
          .where(and(eq(campaigns.id, c.id), eq(campaigns.salonId, c.salonId)))
          .limit(1);
        const campaign = campaignRows[0];
        if (!campaign) continue;

        const category = campaign.type === "MARKETING" ? "marketingOptIn" : "serviceOptIn";
        const targetClients = await db
          .select({
            clientId: clients.id,
            phoneE164: clients.phoneE164,
          })
          .from(clients)
          .leftJoin(consents, and(
            eq(consents.clientId, clients.id),
            eq(consents.salonId, c.salonId),
            eq(consents.channel, "WHATSAPP")
          ))
          .where(
            and(
              eq(clients.salonId, c.salonId),
              eq(clients.status, "ACTIVE"),
              category === "serviceOptIn"
                ? eq(consents.serviceOptIn, true)
                : eq(consents.marketingOptIn, true),
              isNull(consents.optedOutAt)
            )
          );

        for (const client of targetClients) {
          const dedupeKey = `campaign:${c.id}:client:${client.clientId}`;
          const existing = await db
            .select({ id: outboxMessages.id })
            .from(outboxMessages)
            .where(
              and(
                eq(outboxMessages.salonId, c.salonId),
                eq(outboxMessages.dedupeKey, dedupeKey)
              )
            )
            .limit(1);
          if (existing[0]) continue;

          await db
            .insert(outboxMessages)
            .values({
              salonId: c.salonId,
              campaignId: c.id,
              clientId: client.clientId,
              toPhoneE164: client.phoneE164,
              channel: "WHATSAPP",
              category: campaign.type,
              templateCode: null,
              bodyText: campaign.bodyFr,
              status: "PENDING",
              nextAttemptAt: now,
            });
          totalQueued += 1;
        }

        await db
          .update(campaigns)
          .set({ status: "RUNNING", updatedAt: now })
          .where(eq(campaigns.id, c.id));
      }

      res.status(200).json({ queued: totalQueued, job: "campagnes" });
    } catch (err) {
      res.status(500).json({
        error: { code: "CRON_JOB_FAILED", message: "Échec du job campagnes." },
      });
    }
  });

  // 4. Confirmation IA automatique : envoyer des messages de confirmation
  //    pour les rendez-vous de demain dans les salons avec IA activée.
  internalCronRouter.post("/ia-confirmations", async (_req, res) => {
    try {
      const now = new Date();
      const tomorrowStart = new Date(now);
      tomorrowStart.setHours(0, 0, 0, 0);
      tomorrowStart.setDate(tomorrowStart.getDate() + 1);
      const tomorrowEnd = new Date(tomorrowStart);
      tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);

      // Salons avec IA confirmation activée (config dans settings_json)
      const allSalonsIa = await db
        .select({ id: salons.id, settingsJson: salons.settingsJson })
        .from(salons)
        .where(eq(salons.status, "ACTIVE"));

      const salonsWithIa = [];
      for (const s of allSalonsIa) {
        const settings = (s.settingsJson as any) ?? {};
        if (settings.iaConfirmationActif === true) {
          salonsWithIa.push({ salonId: s.id });
        }
      }

      let queued = 0;
      for (const s of salonsWithIa) {
        const salonId = s.salonId;

        // Rendez-vous BOOKED pour demain, sans conversation IA existante en cours
        const rdvs = await db
          .select({
            appointmentId: appointments.id,
            clientId: appointments.clientId,
            startsAt: appointments.startsAt,
          })
          .from(appointments)
          .where(
            and(
              eq(appointments.salonId, salonId),
              eq(appointments.status, "BOOKED"),
              sql`${appointments.startsAt} >= ${tomorrowStart}`,
              sql`${appointments.startsAt} < ${tomorrowEnd}`
            )
          )
          .limit(50);

        for (const rdv of rdvs) {
          // Vérifier qu'il n'y a pas déjà une conversation IA en cours pour ce RDV
          const existingConv = await db
            .select({ id: iaConversations.id })
            .from(iaConversations)
            .where(
              and(
                eq(iaConversations.appointmentId, rdv.appointmentId),
                eq(iaConversations.status, "en_cours")
              )
            )
            .limit(1);
          if (existingConv[0]) continue;

          // Client et consentement
          const client = await db
            .select({ id: clients.id, phoneE164: clients.phoneE164, firstName: clients.firstName })
            .from(clients)
            .where(and(eq(clients.id, rdv.clientId), eq(clients.salonId, salonId)))
            .limit(1);
          if (!client[0] || !client[0].phoneE164) continue;

          const consent = await db
            .select({ serviceOptIn: consents.serviceOptIn, optedOutAt: consents.optedOutAt })
            .from(consents)
            .where(
              and(
                eq(consents.clientId, rdv.clientId),
                eq(consents.salonId, salonId),
                eq(consents.channel, "WHATSAPP")
              )
            )
            .limit(1);
          if (!consent[0] || !consent[0].serviceOptIn || consent[0].optedOutAt !== null) continue;

          // Créer conversation IA
          const convInsert = await db
            .insert(iaConversations)
            .values({
              salonId,
              clientId: rdv.clientId,
              appointmentId: rdv.appointmentId,
              messagesJson: [],
              status: "en_cours",
              confirmation: null,
            })
            .returning({ id: iaConversations.id });
          const conv = convInsert[0];

          const prenom = client[0].firstName || "client";
          const rdvDate = new Date(rdv.startsAt);
          const message = `Bonjour ${prenom}, voulez-vous confirmer votre rendez-vous le ${rdvDate.toLocaleDateString("fr-FR")} à ${rdvDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ? Répondez OUI, NON ou REPORTER.`;

          await db.insert(outboxMessages).values({
            salonId,
            clientId: rdv.clientId,
            toPhoneE164: client[0].phoneE164,
            channel: "WHATSAPP",
            category: "SERVICE",
            templateCode: "IA_CONFIRMATION",
            bodyText: message,
            status: "PENDING",
            nextAttemptAt: now,
          });
          queued += 1;
        }
      }

      res.status(200).json({ queued, job: "ia-confirmations" });
    } catch (err) {
      res.status(500).json({
        error: { code: "CRON_JOB_FAILED", message: "Échec du job ia-confirmations." },
      });
    }
  });

  // 5. Relances de forfaits prépayés : solde faible ou expiration proche.
  internalCronRouter.post("/relances-forfaits", async (_req, res) => {
    try {
      const now = new Date();
      const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const dateKey = now.toISOString().slice(0, 10);

      await db
        .update(clientPasses)
        .set({ status: "EXPIRED", updatedAt: now })
        .where(and(eq(clientPasses.status, "ACTIVE"), lte(clientPasses.expiresAt, now)));

      const candidates = await db
        .select({
          pass: clientPasses,
          clientId: clients.id,
          phoneE164: clients.phoneE164,
          firstName: clients.firstName,
          salonName: salons.name,
        })
        .from(clientPasses)
        .innerJoin(clients, eq(clientPasses.clientId, clients.id))
        .innerJoin(salons, eq(clientPasses.salonId, salons.id))
        .where(
          and(
            eq(clientPasses.status, "ACTIVE"),
            eq(clients.status, "ACTIVE"),
            eq(salons.status, "ACTIVE"),
            or(
              lte(clientPasses.remainingSessions, 1),
              lte(clientPasses.expiresAt, soon)
            )
          )
        )
        .limit(500);

      let queued = 0;
      for (const row of candidates) {
        if (!row.phoneE164) continue;
        const consentRows = await db
          .select({ serviceOptIn: consents.serviceOptIn, optedOutAt: consents.optedOutAt })
          .from(consents)
          .where(
            and(
              eq(consents.clientId, row.clientId),
              eq(consents.salonId, row.pass.salonId),
              eq(consents.channel, "WHATSAPP")
            )
          )
          .limit(1);
        const consent = consentRows[0];
        if (!consent || !consent.serviceOptIn || consent.optedOutAt !== null) continue;

        const dedupeKey = `pass-reminder:${row.pass.id}:${dateKey}`;
        const existing = await db
          .select({ id: outboxMessages.id })
          .from(outboxMessages)
          .where(
            and(
              eq(outboxMessages.salonId, row.pass.salonId),
              eq(outboxMessages.dedupeKey, dedupeKey)
            )
          )
          .limit(1);
        if (existing[0]) continue;

        const expiresLabel = row.pass.expiresAt.toLocaleDateString("fr-FR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          timeZone: "Africa/Libreville",
        });
        const body = `Bonjour ${row.firstName || "cliente"}, votre forfait « ${row.pass.planName} » chez ${row.salonName} : il vous reste ${row.pass.remainingSessions} ${row.pass.sessionLabel}(s), valable jusqu'au ${expiresLabel}. À bientôt !`;

        const inserted = await db
          .insert(outboxMessages)
          .values({
            salonId: row.pass.salonId,
            clientId: row.clientId,
            toPhoneE164: row.phoneE164,
            channel: "WHATSAPP",
            category: "SERVICE",
            templateCode: "PASS_REMINDER",
            bodyText: body,
            metadataJson: { passId: row.pass.id, remainingSessions: row.pass.remainingSessions },
            status: "PENDING",
            dedupeKey,
            nextAttemptAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: outboxMessages.id });
        if (inserted[0]) queued += 1;
      }

      res.status(200).json({ queued, job: "relances-forfaits" });
    } catch {
      res.status(500).json({
        error: { code: "CRON_JOB_FAILED", message: "Échec du job relances-forfaits." },
      });
    }
  });

  app.use("/internal/cron", internalCronRouter);

  const internalWorkerRouter = express.Router();
  internalWorkerRouter.use(createHmacAuthMiddleware(env.INTERNAL_HMAC_SECRET));
  app.use("/internal/worker", internalWorkerRouter);

  app.use("/api/v1/auth", createAuthRouter(db, env));
  app.use("/api/v1/admin", createAdminSalonsRouter(db, env));
  app.use("/api/v1/admin/stats", createAdminStatsRouter(db, env));
  app.use("/api/v1/salons/:salonId/clients", createClientsRouter(db, env));
  app.use("/api/v1/salons/:salonId/memberships", createMembershipsRouter(db, env));
  app.use("/api/v1/salons/:salonId", createSalonScopedRouter(db, env));
  app.use("/api/v1/salons/:salonId/programs", createProgramsRouter(db, env));
  app.use("/api/v1/salons/:salonId/catalog/services", createCatalogServicesRouter(db, env));
  app.use(
    "/api/v1/salons/:salonId/clients/:clientId/cards",
    createClientCardsRouter(db, env)
  );
  app.use(
    "/api/v1/salons/:salonId/clients/:clientId/cards/lookup",
    createStaffCardLookupRouter(db, env)
  );
  app.use("/api/v1/cards", createPublicCardsRouter(db, env));
  app.use("/api/v1/salons/:salonId/visits", createVisitsRouter(db, env));
  app.use("/api/v1/salons/:salonId/pass-plans", createPassPlansRouter(db, env));
  app.use("/api/v1/salons/:salonId/passes", createSalonPassesRouter(db, env));
  app.use(
    "/api/v1/salons/:salonId/clients/:clientId/passes",
    createClientPassesRouter(db, env)
  );
  app.use("/api/v1/salons/:salonId/referrals", createReferralsRouter(db, env));
  app.use("/api/v1/salons/:salonId/redemptions", createRedemptionsRouter(db, env));
  app.use("/api/v1/salons/:salonId/appointments", createAppointmentsRouter(db, env));
  app.use("/api/v1/salons/:salonId/campaigns", createCampaignsRouter(db, env));
  app.use("/api/v1/salons/:salonId/relances", createRelancesRouter(db, env));
  app.use("/api/v1/salons/:salonId/ia-confirmation", createIaConfirmationRouter(db, env));
  app.use("/api/v1/salons/:salonId/subscription", createSubscriptionsRouter(db, env));
  app.use("/api/v1/stats", createStatsRouter(db, env));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
