import { Router, type RequestHandler } from "express";
import {
  AppError,
  cancelPassSchema,
  clientPassListQuerySchema,
  consumePassSchema,
  createClientPassSchema,
  createPassPlanSchema,
  extendPassSchema,
  giftPassSchema,
  passPlanListQuerySchema,
  passReminderQuerySchema,
  salonPassListQuerySchema,
  updatePassPlanSchema,
  uuidSchema,
  type CancelPassInput,
  type ClientPassListQuery,
  type ConsumePassInput,
  type CreateClientPassInput,
  type CreatePassPlanInput,
  type ExtendPassInput,
  type GiftPassInput,
  type PassPlanListQuery,
  type PassReminderQuery,
  type SalonPassListQuery,
  type UpdatePassPlanInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import { PassesService, type PassActor } from "./passes.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

function paramOf(req: Parameters<RequestHandler>[0], name: string): string {
  const params = req.params as Record<string, string | undefined>;
  const value = params[name];
  if (!value) throw AppError.badRequest("INVALID_PATH_PARAM", `Paramètre ${name} manquant.`);
  return uuidSchema.parse(value);
}

function actorOf(req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]): PassActor {
  const salonContext = res.locals.salonContext;
  if (!salonContext || !req.auth) throw AppError.unauthorized();
  return { userId: req.auth.userId, membershipId: salonContext.membershipId };
}

/** Catalogue des forfaits prépayés du salon. */
export function createPassPlansRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new PassesService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", validateQuery(passPlanListQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const query = queryOf<PassPlanListQuery>(res);
      res.status(200).json({
        data: await service.listPlans(salonContext.salonId, query.includeInactive),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(createPassPlanSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const plan = await service.createPlan(
          salonContext.salonId,
          bodyOf<CreatePassPlanInput>(res),
          req.auth.userId
        );
        res.status(201).json({ plan });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    "/:planId",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(updatePassPlanSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const planId = paramOf(req, "planId");
        const plan = await service.updatePlan(
          salonContext.salonId,
          planId,
          bodyOf<UpdatePassPlanInput>(res),
          req.auth.userId
        );
        res.status(200).json({ plan });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

/** Forfaits du salon (vue globale + clients à relancer). */
export function createSalonPassesRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new PassesService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", validateQuery(salonPassListQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res
        .status(200)
        .json(
          await service.listSalonPasses(
            salonContext.salonId,
            queryOf<SalonPassListQuery>(res)
          )
        );
    } catch (error) {
      next(error);
    }
  });

  router.get("/a-relancer", validateQuery(passReminderQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res.status(200).json({
        data: await service.listToRemind(
          salonContext.salonId,
          queryOf<PassReminderQuery>(res)
        ),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

/** Forfaits prépayés d'un client : achat, consommation, geste, prolongation, annulation. */
export function createClientPassesRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new PassesService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", validateQuery(clientPassListQuerySchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const clientId = paramOf(req, "clientId");
      res.status(200).json({
        data: await service.listClientPasses(
          salonContext.salonId,
          clientId,
          queryOf<ClientPassListQuery>(res)
        ),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/", validateBody(createClientPassSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const clientId = paramOf(req, "clientId");
      const result = await service.purchase(
        salonContext.salonId,
        clientId,
        bodyOf<CreateClientPassInput>(res),
        actorOf(req, res)
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:passId", async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const clientId = paramOf(req, "clientId");
      const passId = paramOf(req, "passId");
      res
        .status(200)
        .json(await service.getPassDetail(salonContext.salonId, clientId, passId));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/:passId/consume",
    validateBody(consumePassSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = paramOf(req, "clientId");
        const passId = paramOf(req, "passId");
        const result = await service.consumeManual(
          salonContext.salonId,
          clientId,
          passId,
          bodyOf<ConsumePassInput>(res),
          actorOf(req, res)
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/:passId/gift",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(giftPassSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = paramOf(req, "clientId");
        const passId = paramOf(req, "passId");
        const result = await service.gift(
          salonContext.salonId,
          clientId,
          passId,
          bodyOf<GiftPassInput>(res),
          actorOf(req, res)
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/:passId/extend",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(extendPassSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = paramOf(req, "clientId");
        const passId = paramOf(req, "passId");
        const result = await service.extend(
          salonContext.salonId,
          clientId,
          passId,
          bodyOf<ExtendPassInput>(res),
          actorOf(req, res)
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/:passId/cancel",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(cancelPassSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const clientId = paramOf(req, "clientId");
        const passId = paramOf(req, "passId");
        const result = await service.cancel(
          salonContext.salonId,
          clientId,
          passId,
          bodyOf<CancelPassInput>(res),
          actorOf(req, res)
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
