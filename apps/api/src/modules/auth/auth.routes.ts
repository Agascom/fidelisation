import { Router, type RequestHandler } from "express";
import {
  changePasswordSchema,
  loginSchema,
  refreshTokenSchema,
  setupSuperAdminSchema,
  type ChangePasswordInput,
  type LoginInput,
  type RefreshTokenInput,
  type SetupSuperAdminInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { AppError } from "@fideli/shared";
import { createRequireAuth } from "../../middleware/auth";
import { rateLimit } from "../../middleware/rate-limit";
import { validateBody } from "../../middleware/validate";
import { AuthService } from "./auth.service";

function getValidatedBody<T>(res: Parameters<RequestHandler>[1]): T {
  return res.locals.validatedBody as T;
}

export function createAuthRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  const service = new AuthService(db, env);
  const requireAuth = createRequireAuth(db, env.JWT_ACCESS_SECRET);

  router.get("/setup-status", async (_req, res, next) => {
    try {
      res.status(200).json(await service.getSetupStatus());
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/setup",
    rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: "auth_setup" }),
    validateBody(setupSuperAdminSchema),
    async (req, res, next) => {
      try {
        const body = getValidatedBody<SetupSuperAdminInput>(res);
        const deviceLabel = req.get("x-device-name") ?? undefined;
        const result = await service.setupFirstSuperAdmin({
          fullName: body.fullName,
          email: body.email,
          password: body.password,
          ...(deviceLabel ? { deviceLabel } : {}),
        });
        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/login",
    rateLimit({ windowMs: 15 * 60 * 1000, max: 20, keyPrefix: "auth_login" }),
    validateBody(loginSchema),
    async (req, res, next) => {
      try {
        const body = getValidatedBody<LoginInput>(res);
        const deviceLabel = req.get("x-device-name") ?? undefined;
        const result = await service.login({
          identifier: body.identifier,
          password: body.password,
          ...(deviceLabel ? { deviceLabel } : {}),
        });
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/refresh",
    rateLimit({ windowMs: 15 * 60 * 1000, max: 60, keyPrefix: "auth_refresh" }),
    validateBody(refreshTokenSchema),
    async (_req, res, next) => {
      try {
        const body = getValidatedBody<RefreshTokenInput>(res);
        const result = await service.refresh({ refreshToken: body.refreshToken });
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.post("/logout", validateBody(refreshTokenSchema), async (req, res, next) => {
    try {
      const body = getValidatedBody<RefreshTokenInput>(res);
      await service.logout(body.refreshToken, req.auth?.userId);
      res.status(200).json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.post("/logout-all", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.userId;
      if (!userId) throw AppError.unauthorized();
      await service.logoutAll(userId);
      res.status(200).json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.get("/me", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.userId;
      if (!userId) throw AppError.unauthorized();
      const user = await service.buildUserDto(userId);
      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/password/change",
    requireAuth,
    validateBody(changePasswordSchema),
    async (req, res, next) => {
      try {
        const userId = req.auth?.userId;
        if (!userId) throw AppError.unauthorized();
        const body = getValidatedBody<ChangePasswordInput>(res);
        const result = await service.changePassword({
          userId,
          currentPassword: body.currentPassword,
          newPassword: body.newPassword,
        });
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
