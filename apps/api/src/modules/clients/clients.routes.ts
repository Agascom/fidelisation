import { Router, type RequestHandler } from "express";
import {
  AppError,
  clientListQuerySchema,
  createClientSchema,
  uuidSchema,
  type CreateClientInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import { ClientsService } from "./clients.service";
import { CardsService } from "../cards/cards.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

export function createClientsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const cardsService = new CardsService(db, env);
  const service = new ClientsService(db, cardsService);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.post("/", validateBody(createClientSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const { client, cards } = await service.create(
        salonContext.salonId,
        bodyOf<CreateClientInput>(res),
        req.auth.userId
      );
      res.status(201).json({ client, cards });
    } catch (error) {
      next(error);
    }
  });

  router.get("/", validateQuery(clientListQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const q = queryOf<{ search?: string; page: number; limit: number }>(res);
      const result = await service.list({
        salonId: salonContext.salonId,
        page: q.page,
        limit: q.limit,
        ...(q.search ? { search: q.search } : {}),
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  // Route d'export réservée au gérant (l'employé n'a PAS le droit d'exporter)
  router.get(
    "/:clientId/export",
    createRequireSalonScope(db, ["MANAGER"]),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = uuidSchema.parse(req.params.clientId);
        const data = await service.exportClientData(salonContext.salonId, clientId, req.auth.userId);
        res.status(200).json(data);
      } catch (error) {
        next(error);
      }
    }
  );

  router.delete(
    "/:clientId",
    createRequireSalonScope(db, ["MANAGER"]),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = uuidSchema.parse(req.params.clientId);
        const client = await service.anonymizeClient(
          salonContext.salonId,
          clientId,
          req.auth.userId
        );
        res.status(200).json({ client, anonymized: true });
      } catch (error) {
        next(error);
      }
    }
  );

  router.get("/:clientId", async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const clientId = uuidSchema.parse(req.params.clientId);
      const client = await service.getByIdInSalon(salonContext.salonId, clientId);
      res.status(200).json({ client });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
