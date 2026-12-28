import { Router, type RequestHandler } from "express";
import {
  AppError,
  createProgramSchema,
  updateProgramSchema,
  uuidSchema,
  type CreateProgramInput,
  type UpdateProgramInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { ProgramsService } from "./programs.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

export function createProgramsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new ProgramsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db));

  router.get("/", async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      res.status(200).json({ data: await service.list(salonContext.salonId) });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(createProgramSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const program = await service.create(
          salonContext.salonId,
          bodyOf<CreateProgramInput>(res),
          req.auth.userId
        );
        res.status(201).json({ program });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    "/:programId",
    createRequireSalonScope(db, ["MANAGER"]),
    validateBody(updateProgramSchema),
    async (req, res, next) => {
      try {
        const salonContext = res.locals.salonContext;
        if (!salonContext || !req.auth) throw AppError.unauthorized();
        const programId = uuidSchema.parse(req.params.programId);
        const program = await service.update(
          salonContext.salonId,
          programId,
          bodyOf<UpdateProgramInput>(res),
          req.auth.userId
        );
        res.status(200).json({ program });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
