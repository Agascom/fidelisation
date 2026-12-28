import { Router, type RequestHandler } from "express";
import { AppError } from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth } from "../../middleware/auth";
import { AdminStatsService } from "./admin-stats.service";

const requireSuperAdmin: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(AppError.unauthorized());
    return;
  }
  if (!req.auth.isSuperAdmin) {
    next(AppError.forbidden("SUPER_ADMIN_ONLY", "Cette action est réservée au super administrateur."));
    return;
  }
  next();
};

export function createAdminStatsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  const service = new AdminStatsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, requireSuperAdmin);

  router.get("/global", async (_req, res, next) => {
    try {
      res.status(200).json(await service.globalSummary());
    } catch (error) {
      next(error);
    }
  });

  router.get("/bysalon", async (_req, res, next) => {
    try {
      res.status(200).json({ data: await service.bySalon() });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
