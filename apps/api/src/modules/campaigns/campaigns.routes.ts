import { Router, type RequestHandler } from "express";
import {
  AppError,
  campaignListQuerySchema,
  createCampaignSchema,
  uuidSchema,
  type CampaignListQuery,
  type CreateCampaignInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import { CampaignsService } from "./campaigns.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

export function createCampaignsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new CampaignsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", validateQuery(campaignListQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res.status(200).json(
        await service.list(salonContext.salonId, queryOf<CampaignListQuery>(res))
      );
    } catch (error) {
      next(error);
    }
  });

  router.post("/", validateBody(createCampaignSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const campaign = await service.create(
        salonContext.salonId,
        bodyOf<CreateCampaignInput>(res),
        req.auth.userId
      );
      res.status(201).json({ campaign });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/:campaignId/confirm",
    createRequireSalonScope(db, ["MANAGER"]),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const campaignId = uuidSchema.parse(req.params.campaignId);
        const updated = await service.confirm(salonContext.salonId, campaignId, req.auth.userId);
        res.status(200).json({ campaign: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/:campaignId/execute",
    createRequireSalonScope(db, ["MANAGER"]),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const campaignId = uuidSchema.parse(req.params.campaignId);
        const result = await service.execute(salonContext.salonId, campaignId, req.auth.userId);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
