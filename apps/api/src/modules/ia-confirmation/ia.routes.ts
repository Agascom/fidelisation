import { Router, type RequestHandler } from "express";
import {
  AppError,
  iaConfirmationConfigSchema,
  iaMessageSendSchema,
  iaReponseClientSchema,
  uuidSchema,
  type IaConfirmationConfigInput,
  type IaMessageSendInput,
  type IaReponseClientInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { IaConfirmationService } from "./ia.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

export function createIaConfirmationRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new IaConfirmationService(db);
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

  router.patch("/config", validateBody(iaConfirmationConfigSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const updated = await service.updateConfig(
        salonContext.salonId,
        bodyOf<IaConfirmationConfigInput>(res),
        req.auth.userId
      );
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  });

  /** Envoyer une confirmation de rendez-vous par IA (WhatsApp) */
  router.post("/confirmation/envoyer", validateBody(iaMessageSendSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const config = await service.getConfig(salonContext.salonId);
      if (!config.actif) {
        throw AppError.forbidden("IA_CONFIRMATION_DESACTIVE", "La confirmation IA n'est pas activée pour ce salon.");
      }
      const { salonId: _ignored, ...messageInput } = bodyOf<IaMessageSendInput>(res);
      const result = await service.sendConfirmation(
        { salonId: salonContext.salonId, ...messageInput },
        req.auth.userId
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  /** Traiter une réponse client au chatbot IA */
  router.post("/confirmation/repondre", validateBody(iaReponseClientSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const result = await service.traiterReponse(
        bodyOf<IaReponseClientInput>(res),
        req.auth?.userId ?? null
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  /** Historique des conversations IA */
  router.get("/conversations", async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const clientId = (_req.query as { clientId?: string }).clientId;
      res.status(200).json(await service.listConversations(salonContext.salonId, clientId));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
