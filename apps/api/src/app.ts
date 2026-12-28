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
import { createReferralsRouter } from "./modules/referrals/referrals.routes";
import { createRedemptionsRouter } from "./modules/redemptions/redemptions.routes";
import { createAppointmentsRouter } from "./modules/appointments/appointments.routes";
import { createCampaignsRouter } from "./modules/campaigns/campaigns.routes";
import { createAdminStatsRouter } from "./modules/admin-stats/admin-stats.routes";
import { createHealthRouter } from "./modules/health/health.routes";
import { createOpenApiDocument } from "./openapi/openapi";
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  clients,
  consents,
  messageTemplates,
  outboxMessages,
  visits,
  appointments,
  services,
  campaigns,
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
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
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

  // 1. Relances d'inactivité : pour chaque client actif, si la prochaine échéance
  //    (dernière visite + 14 jours) est dans 2 jours et qu'aucun RDV n'est prévu,
  //    écrire un message outbox de relance.
  internalCronRouter.post("/relances", async (_req, res) => {
    try {
      const now = new Date();
      const twoDaysLater = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

      // Clients avec une dernière visite et sans RDV à venir, dont l'échéance est dans ~2 jours
      const clientsToRelance = await db
        .select({
          clientId: clients.id,
          salonId: clients.salonId,
          phoneE164: clients.phoneE164,
          firstName: clients.firstName,
          lastVisitAt: visits.visitedAt,
        })
        .from(clients)
        .innerJoin(
          visits,
          and(
            eq(visits.clientId, clients.id),
            eq(visits.salonId, clients.salonId),
            eq(visits.status, "VALIDATED")
          )
        )
        .where(
          and(
            eq(clients.status, "ACTIVE")
          )
        )
        .limit(100);

      let queued = 0;
      for (const c of clientsToRelance) {
        const consentRow = await db
          .select({ serviceOptIn: consents.serviceOptIn, optedOutAt: consents.optedOutAt })
          .from(consents)
          .where(
            and(
              eq(consents.clientId, c.clientId),
              eq(consents.salonId, c.salonId),
              eq(consents.channel, "WHATSAPP")
            )
          )
          .limit(1);
        const consent = consentRow[0];
        if (!consent || !consent.serviceOptIn || consent.optedOutAt !== null) continue;

        const lastVisit = c.lastVisitAt ? new Date(c.lastVisitAt) : now;
        const dueDate = new Date(lastVisit.getTime() + 14 * 24 * 60 * 60 * 1000);
        const dueInDays = Math.round((dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        if (dueInDays !== 2) continue;

        // Aucun RDV programmé pour ce client
        const existingAppt = await db
          .select({ id: appointments.id })
          .from(appointments)
          .where(
            and(
              eq(appointments.clientId, c.clientId),
              eq(appointments.salonId, c.salonId),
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
              eq(messageTemplates.salonId, c.salonId),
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
            salonId: c.salonId,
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
  app.use("/api/v1/salons/:salonId/referrals", createReferralsRouter(db, env));
  app.use("/api/v1/salons/:salonId/redemptions", createRedemptionsRouter(db, env));
  app.use("/api/v1/salons/:salonId/appointments", createAppointmentsRouter(db, env));
  app.use("/api/v1/salons/:salonId/campaigns", createCampaignsRouter(db, env));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
