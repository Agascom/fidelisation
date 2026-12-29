import { Router, type RequestHandler } from "express";
import {
  AppError,
  cardTokenLookupSchema,
  createCardSchema,
  updateCardConsentsSchema,
  uuidSchema,
  type CardTokenLookupInput,
  type CreateCardInput,
  type UpdateCardConsentsInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { rateLimit } from "../../middleware/rate-limit";
import { validateBody } from "../../middleware/validate";
import { generateQrPngBuffer } from "../../utils/qr";
import { CardsService } from "./cards.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

/** Routes de gestion des cartes d'un client, scopées au salon authentifié. */
export function createClientCardsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new CardsService(db, env);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const clientId = uuidSchema.parse((req.params as { clientId: string }).clientId);
      res.status(200).json({ data: await service.listClientCards(salonContext.salonId, clientId) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/", validateBody(createCardSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const clientId = uuidSchema.parse((req.params as { clientId: string }).clientId);
      const issued = await service.issue(
        salonContext.salonId,
        clientId,
        bodyOf<CreateCardInput>(res).programId,
        req.auth.userId
      );
      res.status(201).json(issued);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/:cardId/rotate-token",
    createRequireSalonScope(db, ["MANAGER"]),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = uuidSchema.parse((req.params as { clientId: string }).clientId);
        const cardId = uuidSchema.parse(req.params.cardId);
        res.status(200).json(
          await service.rotateToken(salonContext.salonId, clientId, cardId, req.auth.userId)
        );
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/:cardId/revoke",
    createRequireSalonScope(db, ["MANAGER"]),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = uuidSchema.parse((req.params as { clientId: string }).clientId);
        const cardId = uuidSchema.parse(req.params.cardId);
        const card = await service.revoke(salonContext.salonId, clientId, cardId, req.auth.userId);
        res.status(200).json({ card, revoked: true });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

/** Résolution d'un QR scanné par le personnel dans son propre salon. */
export function createStaffCardLookupRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new CardsService(db, env);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  // Monté sur `/api/v1/salons/:salonId/clients/:clientId/cards/lookup` (voir app.ts).
  router.post("/", validateBody(cardTokenLookupSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const found = await service.lookupByTokenInSalon(
        salonContext.salonId,
        bodyOf<CardTokenLookupInput>(res).token
      );
      res.status(200).json(found);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

/** Routes publiques de la carte client (jeton long, sans mot de passe). */
export function createPublicCardsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  const service = new CardsService(db, env);
  const publicRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    keyPrefix: "public-card",
  });

  router.use(publicRateLimit);

  router.get("/:publicToken/qr", async (req, res, next) => {
    try {
      const publicToken = String(req.params.publicToken);
      await service.assertActiveToken(publicToken);
      const png = await generateQrPngBuffer(
        `${env.PUBLIC_WEB_URL.replace(/\/+$/, "")}/carte/${encodeURIComponent(publicToken)}`
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(200).type("image/png").send(png);
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    "/:publicToken/consents",
    validateBody(updateCardConsentsSchema),
    async (req, res, next) => {
      try {
        const result = await service.updateConsentsByToken(
          String(req.params.publicToken),
          bodyOf<UpdateCardConsentsInput>(res)
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.get("/:publicToken", async (req, res, next) => {
    try {
      const card = await service.getPublicCard(String(req.params.publicToken));
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json(card);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
