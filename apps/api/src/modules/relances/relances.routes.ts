import { Router, type RequestHandler } from "express";
import {
  AppError,
  relanceConfigSchema,
  clientRelancePreferencesSchema,
  uuidSchema,
  type RelanceConfigInput,
  type ClientRelancePreferencesInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { RelancesService } from "./relances.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

export function createRelancesRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new RelancesService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/config", async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res.status(200).json(await service.getConfig(salonContext.salonId));
    } catch (error) {
      next(error);
    }
  });

  router.patch("/config", validateBody(relanceConfigSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const updated = await service.updateConfig(
        salonContext.salonId,
        bodyOf<RelanceConfigInput>(res),
        req.auth.userId
      );
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.get("/clients/:clientId/preferences", async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const clientId = uuidSchema.parse(req.params.clientId);
      res.status(200).json(await service.getClientPreferences(salonContext.salonId, clientId));
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    "/clients/:clientId/preferences",
    validateBody(clientRelancePreferencesSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = uuidSchema.parse(req.params.clientId);
        const updated = await service.updateClientPreferences(
          salonContext.salonId,
          clientId,
          bodyOf<ClientRelancePreferencesInput>(res),
          req.auth.userId
        );
        res.status(200).json(updated);
      } catch (error) {
        next(error);
      }
    }
  );

  /** Liste les clients à relancer aujourd'hui (pour le personnel / cron) */
  router.get("/a-relancer", async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res.status(200).json(await service.clientsARelancer(salonContext.salonId));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
