import { Router, type RequestHandler } from "express";
import { z } from "zod";
import {
  AppError,
  createSalonSchema,
  updateSalonSchema,
  uuidSchema,
  type CreateSalonInput,
  type UpdateSalonInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope, requireSuperAdmin } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import { SalonsService } from "./salons.service";
import { getSalonDashboardSummary } from "./dashboard.service";

const listAdminQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

const subscriptionSchema = z
  .object({
    planCode: z.string().trim().min(2).max(40),
    status: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"]),
    periodStart: z.iso.datetime().optional(),
    periodEnd: z.iso.datetime(),
    amountXaf: z.number().int().min(0).max(100_000_000).default(0),
    paymentMethodManual: z.string().trim().max(60).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

export function createAdminSalonsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  const service = new SalonsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, requireSuperAdmin);

  router.get("/salons", validateQuery(listAdminQuerySchema), async (_req, res, next) => {
    try {
      const q = queryOf<{ page: number; limit: number; search?: string; status?: string }>(res);
      const result = await service.listForAdmin(q);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post("/salons", validateBody(createSalonSchema), async (req, res, next) => {
    try {
      if (!req.auth) throw AppError.unauthorized();
      const salon = await service.createSalon(bodyOf<CreateSalonInput>(res), req.auth.userId);
      res.status(201).json({ salon });
    } catch (error) {
      next(error);
    }
  });

  router.get("/salons/:salonId", async (req, res, next) => {
    try {
      const salonId = uuidSchema.parse(req.params.salonId);
      const result = await service.getDetail(salonId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/salons/:salonId", validateBody(updateSalonSchema), async (req, res, next) => {
    try {
      if (!req.auth) throw AppError.unauthorized();
      const salonId = uuidSchema.parse(req.params.salonId);
      const salon = await service.updateSalon({
        salonId,
        input: bodyOf<UpdateSalonInput>(res),
        actorUserId: req.auth.userId,
        allowStatusChange: true,
      });
      res.status(200).json({ salon });
    } catch (error) {
      next(error);
    }
  });

  router.put(
    "/salons/:salonId/subscription",
    validateBody(subscriptionSchema),
    async (req, res, next) => {
      try {
        if (!req.auth) throw AppError.unauthorized();
        const salonId = uuidSchema.parse(req.params.salonId);
        const body = bodyOf<{
          planCode: string;
          status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";
          periodStart?: string;
          periodEnd: string;
          amountXaf: number;
          paymentMethodManual?: string;
          notes?: string;
        }>(res);
        const subscription = await service.upsertSubscription({
          salonId,
          ...body,
          actorUserId: req.auth.userId,
        });
        res.status(200).json({ subscription });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

export function createSalonScopedRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new SalonsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.get("/", requireAuth, createRequireSalonScope(db), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const { salon } = await service.getDetail(salonContext.salonId);
      res.status(200).json({ salon });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/", requireAuth, createRequireSalonScope(db, ["MANAGER"]), validateBody(updateSalonSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const salon = await service.updateSalon({
        salonId: salonContext.salonId,
        input: bodyOf<UpdateSalonInput>(res),
        actorUserId: req.auth.userId,
        allowStatusChange: false,
      });
      res.status(200).json({ salon });
    } catch (error) {
      next(error);
    }
  });

  router.get("/dashboard/summary", requireAuth, createRequireSalonScope(db), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const summary = await getSalonDashboardSummary(db, salonContext.salonId);
      res.status(200).json(summary);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
