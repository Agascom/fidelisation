import type { RequestHandler } from "express";
import { and, eq } from "drizzle-orm";
import { AppError, uuidSchema, type MembershipRole } from "@fideli/shared";
import type { AppDatabase } from "../config/db";
import { memberships, salons, users } from "../db/schema";
import { verifyAccessTokenJwt } from "../services/token.service";

export interface AccessTokenPayload {
  sub: string;
  isSuperAdmin: boolean;
  type: "access";
}

export function verifyAccessToken(token: string, secret: string): AccessTokenPayload {
  try {
    const verified = verifyAccessTokenJwt(token, secret);
    return {
      sub: verified.sub,
      isSuperAdmin: verified.isSuperAdmin,
      type: "access",
    };
  } catch {
    throw AppError.unauthorized(
      "INVALID_ACCESS_TOKEN",
      "Session invalide ou expirée. Veuillez vous reconnecter."
    );
  }
}

export function createRequireAuth(db: AppDatabase, accessSecret: string): RequestHandler {
  return async (req, _res, next) => {
    try {
      const header = req.get("authorization");
      if (!header || !header.startsWith("Bearer ")) {
        throw AppError.unauthorized("MISSING_BEARER_TOKEN", "Jeton d'accès manquant.");
      }
      const token = header.slice("Bearer ".length).trim();
      const payload = verifyAccessToken(token, accessSecret);

      const found = await db
        .select({
          id: users.id,
          status: users.status,
          isSuperAdmin: users.isSuperAdmin,
        })
        .from(users)
        .where(eq(users.id, payload.sub))
        .limit(1);

      const user = found[0];
      if (!user || user.status !== "ACTIVE") {
        throw AppError.unauthorized("ACCOUNT_INACTIVE", "Ce compte est désactivé ou suspendu.");
      }

      req.auth = {
        userId: user.id,
        isSuperAdmin: user.isSuperAdmin,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const requireSuperAdmin: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(AppError.unauthorized());
    return;
  }
  if (!req.auth.isSuperAdmin) {
    next(AppError.forbidden("SUPER_ADMIN_ONLY", "Cette action est réservée au super administrateur."));
    return;
  }
  next();
};

export function createRequireSalonScope(
  db: AppDatabase,
  allowedRoles?: MembershipRole[]
): RequestHandler {
  return async (req, res, next) => {
    try {
      if (!req.auth) {
        throw AppError.unauthorized();
      }

      const rawSalonId = req.params.salonId;
      const parsed = uuidSchema.safeParse(Array.isArray(rawSalonId) ? rawSalonId[0] : rawSalonId);
      if (!parsed.success) {
        throw AppError.badRequest("INVALID_SALON_ID", "Identifiant de salon invalide.");
      }
      const salonId = parsed.data;

      if (req.auth.isSuperAdmin) {
        const salonRow = await db.query.salons.findFirst({
          where: eq(salons.id, salonId),
        });
        if (!salonRow) {
          throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
        }
        res.locals.salonContext = {
          salonId: salonRow.id,
          role: "SUPER_ADMIN",
          membershipId: null,
        };
        next();
        return;
      }

      const membershipRows = await db
        .select({
          id: memberships.id,
          role: memberships.role,
          status: memberships.status,
          salonStatus: salons.status,
        })
        .from(memberships)
        .innerJoin(salons, eq(memberships.salonId, salons.id))
        .where(and(eq(memberships.userId, req.auth.userId), eq(memberships.salonId, salonId)))
        .limit(1);

      const membership = membershipRows[0];
      if (!membership || membership.status !== "ACTIVE") {
        throw AppError.forbidden("TENANT_ACCESS_DENIED", "Vous n'appartenez pas à ce salon.");
      }

      if (membership.salonStatus !== "ACTIVE") {
        throw AppError.forbidden(
          "SALON_SUSPENDED",
          "Ce salon est suspendu. Contactez le support de la plateforme."
        );
      }

      if (allowedRoles && !allowedRoles.includes(membership.role)) {
        throw AppError.forbidden(
          "INSUFFICIENT_ROLE",
          "Votre rôle ne permet pas d'effectuer cette action."
        );
      }

      res.locals.salonContext = {
        salonId,
        role: membership.role,
        membershipId: membership.id,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}
