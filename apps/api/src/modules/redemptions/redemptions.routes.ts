import { Router, type RequestHandler } from "express";
import {
  AppError,
  redeemRewardSchema,
  uuidSchema,
  type RedeemRewardInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { RedemptionsService } from "./redemptions.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

export function createRedemptionsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new RedemptionsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  /** Récompenses disponibles du client connecté au contexte salon. */
  router.get("/clients/:clientId/rewards", async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const clientId = uuidSchema.parse(req.params.clientId);
      const rewards = await service.listAvailableRewards(salonContext.salonId, clientId);
      res.status(200).json({ data: rewards });
    } catch (error) {
      next(error);
    }
  });

  /** Utilise une récompense sur une visite (idempotente, pas de cumul). */
  router.post("/", validateBody(redeemRewardSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const result = await service.redeem(
        salonContext.salonId,
        bodyOf<RedeemRewardInput>(res),
        req.auth.userId,
        salonContext.membershipId
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
