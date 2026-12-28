import { Router, type RequestHandler } from "express";
import {
  AppError,
  createMembershipSchema,
  updateMembershipSchema,
  uuidSchema,
  type CreateMembershipInput,
  type UpdateMembershipInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { createRequireAuth, createRequireSalonScope } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { MembershipsService } from "./memberships.service";

function bodyOf<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

export function createMembershipsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router({ mergeParams: true });
  const service = new MembershipsService(db);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.use(requireAuth, createRequireSalonScope(db, ["MANAGER"]));

  router.get("/", async (_req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext) throw AppError.forbidden();
      const items = await service.list(salonContext.salonId);
      res.status(200).json({ data: items });
    } catch (error) {
      next(error);
    }
  });

  router.post("/", validateBody(createMembershipSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const result = await service.create(
        salonContext.salonId,
        bodyOf<CreateMembershipInput>(res),
        req.auth.userId
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/:membershipId", validateBody(updateMembershipSchema), async (req, res, next) => {
    try {
      const salonContext = res.locals.salonContext;
      if (!salonContext || !req.auth) throw AppError.unauthorized();
      const membershipId = uuidSchema.parse(req.params.membershipId);
      const updated = await service.update({
        salonId: salonContext.salonId,
        membershipId,
        input: bodyOf<UpdateMembershipInput>(res),
        actorUserId: req.auth.userId,
      });
      res.status(200).json({ membership: updated });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
