import { Router, type RequestHandler } from "express";
import {
  AppError,
  cancelVisitSchema,
  createVisitSchema,
  uuidSchema,
  visitListQuerySchema,
  type CancelVisitInput,
  type CreateVisitInput,
  type VisitListQuery,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import { CardsService } from "../cards/cards.service";
import { PassesService } from "../passes/passes.service";
import { VisitsService } from "./visits.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

export function createVisitsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new VisitsService(db, new CardsService(db, env), new PassesService(db));
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", validateQuery(visitListQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res
        .status(200)
        .json(await service.list(salonContext.salonId, queryOf<VisitListQuery>(res)));
    } catch (error) {
      next(error);
    }
  });

  router.post("/", validateBody(createVisitSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const result = await service.validate(
        salonContext.salonId,
        bodyOf<CreateVisitInput>(res),
        req.auth.userId,
        salonContext.membershipId
      );
      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/:visitId/cancel",
    validateBody(cancelVisitSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const visitId = uuidSchema.parse(req.params.visitId);
        const result = await service.cancel(
          salonContext.salonId,
          visitId,
          bodyOf<CancelVisitInput>(res).reason,
          req.auth.userId,
          salonContext.membershipId
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
