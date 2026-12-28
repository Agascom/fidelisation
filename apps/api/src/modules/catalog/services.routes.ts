import { Router, type RequestHandler } from "express";
import {
  AppError,
  createServiceSchema,
  serviceListQuerySchema,
  updateServiceSchema,
  uuidSchema,
  type CreateServiceInput,
  type UpdateServiceInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import { CatalogServicesService } from "./services.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

export function createCatalogServicesRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new CatalogServicesService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", validateQuery(serviceListQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const q = queryOf<{ includeInactive: boolean }>(res);
      res.status(200).json({ data: await service.list(salonContext.salonId, q.includeInactive) });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(createServiceSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const created = await service.create(
          salonContext.salonId,
          bodyOf<CreateServiceInput>(res),
          req.auth.userId
        );
        res.status(201).json({ service: created });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    "/:serviceId",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(updateServiceSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const serviceId = uuidSchema.parse(req.params.serviceId);
        const updated = await service.update(
          salonContext.salonId,
          serviceId,
          bodyOf<UpdateServiceInput>(res),
          req.auth.userId
        );
        res.status(200).json({ service: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
