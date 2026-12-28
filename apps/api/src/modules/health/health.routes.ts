import { Router } from "express";
import type { Pool } from "pg";
import type { AppEnv } from "../../config/env";
import { pingDatabase } from "../../config/db";

export function createHealthRouter(pool: Pool, env: AppEnv): Router {
  const router = Router();

  // Liveness : ne dépend PAS de la base pour ne pas relancer inutilement l'app sur Hostinger
  router.get("/", (_req, res) => {
    res.status(200).json({
      status: "ok",
      brand: env.BRAND_NAME,
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  });

  // Readiness base : effectue un SELECT 1 avec logique de réveil Neon
  router.get("/db", async (_req, res, next) => {
    try {
      const latencyMs = await pingDatabase(pool, env.DB_WAKE_MAX_ATTEMPTS);
      res.status(200).json({
        status: "ok",
        database: "up",
        latencyMs,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
