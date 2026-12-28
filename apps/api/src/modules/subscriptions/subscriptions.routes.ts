import { Router, type RequestHandler } from "express";
import {
  AppError,
  createSubscriptionSchema,
  updateSubscriptionSchema,
  type CreateSubscriptionInput,
  type UpdateSubscriptionInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { SubscriptionsService } from "./subscriptions.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

export function createSubscriptionsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new SubscriptionsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  /** Détail de l'abonnement du salon courant */
  router.get("/", async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const sub = await service.getBySalon(salonContext.salonId);
      res.status(200).json({ subscription: sub });
    } catch (error) {
      next(error);
    }
  });

  /** Créer un abonnement (gérant du salon ou super admin) */
  router.post("/", validateBody(createSubscriptionSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const created = await service.create(
        salonContext.salonId,
        bodyOf<CreateSubscriptionInput>(res),
        req.auth.userId
      );
      res.status(201).json({ subscription: created });
    } catch (error) {
      next(error);
    }
  });

  /** Modifier l'abonnement du salon courant */
  router.patch("/", validateBody(updateSubscriptionSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const updated = await service.update(
        salonContext.salonId,
        bodyOf<UpdateSubscriptionInput>(res),
        req.auth.userId
      );
      res.status(200).json({ subscription: updated });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
