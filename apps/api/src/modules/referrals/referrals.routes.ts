import { Router, type RequestHandler } from "express";
import {
  AppError,
  createReferralTierSchema,
  referralListQuerySchema,
  updateReferralTierSchema,
  uuidSchema,
  type CreateReferralTierInput,
  type UpdateReferralTierInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import { ReferralsService } from "./referrals.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

export function createReferralsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new ReferralsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", validateQuery(referralListQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res.status(200).json(
        await service.list(salonContext.salonId, queryOf<{ status?: string; page: number; limit: number }>(res))
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/tiers", async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res.status(200).json({ data: await service.listTiers(salonContext.salonId) });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/tiers",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(createReferralTierSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const tier = await service.createTier(
          salonContext.salonId,
          bodyOf<CreateReferralTierInput>(res),
          req.auth.userId
        );
        res.status(201).json({ tier });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    "/tiers/:tierId",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(updateReferralTierSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const tierId = uuidSchema.parse(req.params.tierId);
        const tier = await service.updateTier(
          salonContext.salonId,
          tierId,
          bodyOf<UpdateReferralTierInput>(res),
          req.auth.userId
        );
        res.status(200).json({ tier });
      } catch (error) {
        next(error);
      }
    }
  );

  /** Compteur de filleuls validés + prochain palier pour un client (affiché sur sa carte de parrain). */
  router.get(
    "/clients/:clientId/progress",
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext) throw AppError.forbidden();
        const clientId = uuidSchema.parse(req.params.clientId);
        const progress = await service.nextTier(salonContext.salonId, clientId);
        res.status(200).json(progress);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
