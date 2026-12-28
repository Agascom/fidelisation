import { Router, type RequestHandler } from "express";
import { AppError, statsPeriodSchema, type StatsPeriodQuery } from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateQuery } from "../../middleware/validate";
import { StatsService } from "./stats.service";

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

export function createStatsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  const service = new StatsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth);

  /** Statistiques globales (super admin uniquement) */
  router.get("/admin/detailed", async (_req, res, next) => {
    try {
      if (!_req.auth) throw AppError.unauthorized();
      if (!_req.auth.isSuperAdmin) {
        next(AppError.forbidden("SUPER_ADMIN_ONLY", "Réservé au super administrateur."));
        return;
      }
      res.status(200).json(await service.globalSummary());
    } catch (error) {
      next(error);
    }
  });

  /** Statistiques par salon (super admin uniquement) */
  router.get("/admin/bysalon", async (_req, res, next) => {
    try {
      if (!_req.auth) throw AppError.unauthorized();
      if (!_req.auth.isSuperAdmin) {
        next(AppError.forbidden("SUPER_ADMIN_ONLY", "Réservé au super administrateur."));
        return;
      }
      res.status(200).json({ data: await service.bySalon() });
    } catch (error) {
      next(error);
    }
  });

  /** Statistiques détaillées d'un salon (gérant du salon ou super admin) */
  router.get(
    "/:salonId",
    createRequireSalonScope(db),
    validateQuery(statsPeriodSchema),
    async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const q = queryOf<StatsPeriodQuery>(res);
      res.status(200).json(
        await service.salonDetail(salonContext.salonId, q.dateDebut, q.dateFin)
      );
    } catch (error) {
      next(error);
    }
  });

  return router;
}
