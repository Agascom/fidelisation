import { Router, type RequestHandler } from "express";
import {
  AppError,
  appointmentListQuerySchema,
  availableSlotsQuerySchema,
  createAppointmentSchema,
  updateAppointmentStatusSchema,
  uuidSchema,
  type AppointmentListQuery,
  type AvailableSlotsQuery,
  type CreateAppointmentInput,
  type UpdateAppointmentStatusInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import { AppointmentsService } from "./appointments.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

function queryOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedQuery as T;
}

export function createAppointmentsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new AppointmentsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", validateQuery(appointmentListQuerySchema), async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res.status(200).json(
        await service.list(salonContext.salonId, queryOf<AppointmentListQuery>(res))
      );
    } catch (error) {
      next(error);
    }
  });

  router.get(
    "/available-slots",
    validateQuery(availableSlotsQuerySchema),
    async (_req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext) throw AppError.forbidden();
        res.status(200).json(
          await service.availableSlots(salonContext.salonId, queryOf<AvailableSlotsQuery>(res))
        );
      } catch (error) {
        next(error);
      }
    }
  );

  router.post("/", validateBody(createAppointmentSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const appointment = await service.create(
        salonContext.salonId,
        bodyOf<CreateAppointmentInput>(res),
        req.auth.userId
      );
      res.status(201).json({ appointment });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    "/:appointmentId/status",
    validateBody(updateAppointmentStatusSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const appointmentId = uuidSchema.parse(req.params.appointmentId);
        const updated = await service.updateStatus(
          salonContext.salonId,
          appointmentId,
          bodyOf<UpdateAppointmentStatusInput>(res).status,
          req.auth.userId
        );
        res.status(200).json({ appointment: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
