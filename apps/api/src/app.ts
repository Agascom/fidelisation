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
import { createHealthRouter } from "./modules/health/health.routes";
import { createOpenApiDocument } from "./openapi/openapi";

export interface CreateAppDeps {
  db: AppDatabase;
  pool: Pool;
  env: AppEnv;
}

export function createApp({ db, pool, env }: CreateAppDeps): Express {
  const app = express();

  app.disable("x-powered-by");
  // Un proxy en amont (Hostinger) : on lit l'IP réelle via X-Forwarded-For (1 saut)
  app.set("trust proxy", 1);

  app.use(requestIdMiddleware);
  app.use(requestLoggerMiddleware);

  const allowedOrigins = getCorsOrigins(env);
  app.use(
    cors({
      origin(origin, callback) {
        // Autorise les outils sans en-tête Origin (curl, mobile natif, health checks Hostinger)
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

  // Routes internes protégées. Aucune tâche cron simulée : les jobs réels seront ajoutés
  // aux phases concernées (relances, rappels, expiration). Tant qu'aucun job n'existe,
  // une requête authentifiée reçoit 404 (et 401 sans le secret).
  const internalCronRouter = express.Router();
  internalCronRouter.use(createCronSecretMiddleware(env.CRON_SECRET));
  app.use("/internal/cron", internalCronRouter);

  const internalWorkerRouter = express.Router();
  internalWorkerRouter.use(createHmacAuthMiddleware(env.INTERNAL_HMAC_SECRET));
  app.use("/internal/worker", internalWorkerRouter);

  app.use("/api/v1/auth", createAuthRouter(db, env));
  app.use("/api/v1/admin", createAdminSalonsRouter(db, env));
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

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
