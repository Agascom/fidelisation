import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  AppError,
  normalizeEmail,
  normalizePhoneE164,
  type AuthMembershipDto,
  type AuthTokensDto,
  type AuthUserDto,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import type { AppEnv } from "../../config/env";
import { memberships, salons, users, authRefreshTokens } from "../../db/schema";
import { hashPassword, verifyPassword, verifyPasswordOrDummy } from "../../services/password.service";
import {
  computeRefreshExpiry,
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from "../../services/token.service";
import { recordAuditLog } from "../../services/audit.service";

export class AuthService {
  public constructor(
    private readonly db: AppDatabase,
    private readonly env: AppEnv
  ) {}

  public async login(params: {
    identifier: string;
    password: string;
    deviceLabel?: string;
  }): Promise<{ user: AuthUserDto; tokens: AuthTokensDto }> {
    const raw = params.identifier.trim();
    let userRow: (typeof users.$inferSelect) | undefined;

    if (raw.includes("@")) {
      const email = normalizeEmail(raw);
      const found = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
      userRow = found[0];
    } else {
      const phone = normalizePhoneE164(raw);
      if (phone) {
        const found = await this.db
          .select()
          .from(users)
          .where(or(eq(users.phoneE164, phone), eq(users.email, normalizeEmail(raw))))
          .limit(1);
        userRow = found[0];
      } else {
        const found = await this.db
          .select()
          .from(users)
          .where(eq(users.email, normalizeEmail(raw)))
          .limit(1);
        userRow = found[0];
      }
    }

    const passwordOk = await verifyPasswordOrDummy(userRow?.passwordHash, params.password);

    if (!userRow || !passwordOk) {
      throw AppError.unauthorized("INVALID_CREDENTIALS", "Email/téléphone ou mot de passe incorrect.");
    }

    if (userRow.status !== "ACTIVE") {
      throw AppError.forbidden("ACCOUNT_SUSPENDED", "Ce compte est suspendu ou désactivé.");
    }

    await this.db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, userRow.id));

    const tokens = await this.issueTokenPair(userRow.id, userRow.isSuperAdmin, params.deviceLabel);

    await recordAuditLog(this.db, {
      actorUserId: userRow.id,
      action: "AUTH_LOGIN_SUCCESS",
      entityType: "user",
      entityId: userRow.id,
    });

    return {
      user: await this.buildUserDto(userRow.id),
      tokens,
    };
  }

  private async issueTokenPair(
    userId: string,
    isSuperAdmin: boolean,
    deviceLabel?: string,
    familyId: string = randomUUID()
  ): Promise<AuthTokensDto> {
    const { token, tokenHash } = generateRefreshToken();
    const expiresAt = computeRefreshExpiry(this.env.REFRESH_TOKEN_TTL_DAYS);

    await this.db.insert(authRefreshTokens).values({
      userId,
      familyId,
      tokenHash,
      expiresAt,
      ...(deviceLabel ? { deviceLabel: deviceLabel.slice(0, 120) } : {}),
    });

    const accessToken = signAccessToken(
      { userId, isSuperAdmin },
      this.env.JWT_ACCESS_SECRET,
      this.env.ACCESS_TOKEN_TTL_SECONDS
    );

    return {
      accessToken,
      refreshToken: token,
      tokenType: "Bearer",
      expiresInSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresAt: expiresAt.toISOString(),
    };
  }

  public async refresh(params: {
    refreshToken: string;
    deviceLabel?: string;
  }): Promise<{ user: AuthUserDto; tokens: AuthTokensDto }> {
    const tokenHash = hashRefreshToken(params.refreshToken);
    const now = new Date();

    type TxOutcome =
      | { kind: "REUSED"; userId: string; familyId: string }
      | {
          kind: "ROTATED";
          userId: string;
          tokens: AuthTokensDto;
        };

    const outcome = await this.db.transaction<TxOutcome>(async (tx) => {
      const rows = await tx
        .select()
        .from(authRefreshTokens)
        .where(eq(authRefreshTokens.tokenHash, tokenHash))
        .limit(1)
        .for("update");

      const stored = rows[0];
      if (!stored) {
        throw AppError.unauthorized("INVALID_REFRESH_TOKEN", "Jeton de rafraîchissement invalide.");
      }

      if (stored.revokedAt !== null) {
        // Détection de rejeu d'un refresh token déjà consommé : révocation de TOUTE la famille.
        // IMPORTANT : on retourne un résultat au lieu de lever une erreur ici pour que la
        // transaction COMMIT les révocations et l'audit (un throw provoquerait un ROLLBACK).
        // Seuls les jetons encore actifs de cette famille sont révoqués (les autres appareils ne sont pas affectés).
        await tx
          .update(authRefreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(authRefreshTokens.familyId, stored.familyId),
              isNull(authRefreshTokens.revokedAt)
            )
          );

        await recordAuditLog(tx, {
          actorUserId: stored.userId,
          action: "AUTH_REFRESH_TOKEN_REUSE",
          entityType: "user",
          entityId: stored.userId,
          severity: "SECURITY",
          metadata: { familyId: stored.familyId },
        });

        return { kind: "REUSED", userId: stored.userId, familyId: stored.familyId };
      }

      if (stored.expiresAt.getTime() <= now.getTime()) {
        throw AppError.unauthorized("REFRESH_TOKEN_EXPIRED", "Votre session a expiré. Veuillez vous reconnecter.");
      }

      const foundUsers = await tx
        .select()
        .from(users)
        .where(eq(users.id, stored.userId))
        .limit(1);

      const user = foundUsers[0];
      if (!user || user.status !== "ACTIVE") {
        throw AppError.unauthorized("ACCOUNT_INACTIVE", "Ce compte n'est plus actif.");
      }

      const newRefresh = generateRefreshToken();
      const newExpiresAt = computeRefreshExpiry(this.env.REFRESH_TOKEN_TTL_DAYS);

      const inserted = await tx
        .insert(authRefreshTokens)
        .values({
          userId: user.id,
          familyId: stored.familyId,
          tokenHash: newRefresh.tokenHash,
          expiresAt: newExpiresAt,
          ...(params.deviceLabel ?? stored.deviceLabel
            ? { deviceLabel: (params.deviceLabel ?? stored.deviceLabel ?? "").slice(0, 120) }
            : {}),
        })
        .returning({ id: authRefreshTokens.id });

      const newTokenId = inserted[0]?.id ?? null;

      await tx
        .update(authRefreshTokens)
        .set({
          revokedAt: now,
          lastUsedAt: now,
          ...(newTokenId ? { replacedByTokenId: newTokenId } : {}),
        })
        .where(eq(authRefreshTokens.id, stored.id));

      const accessToken = signAccessToken(
        { userId: user.id, isSuperAdmin: user.isSuperAdmin },
        this.env.JWT_ACCESS_SECRET,
        this.env.ACCESS_TOKEN_TTL_SECONDS
      );

      return {
        kind: "ROTATED",
        userId: user.id,
        tokens: {
          accessToken,
          refreshToken: newRefresh.token,
          tokenType: "Bearer",
          expiresInSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
          refreshExpiresAt: newExpiresAt.toISOString(),
        },
      };
    });

    if (outcome.kind === "REUSED") {
      throw AppError.unauthorized(
        "REFRESH_TOKEN_REUSED",
        "Session compromise détectée. Veuillez vous reconnecter."
      );
    }

    return {
      user: await this.buildUserDto(outcome.userId),
      tokens: outcome.tokens,
    };
  }

  public async logout(refreshToken: string, actorUserId?: string): Promise<void> {
    const tokenHash = hashRefreshToken(refreshToken);
    await this.db
      .update(authRefreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(authRefreshTokens.tokenHash, tokenHash));

    if (actorUserId) {
      await recordAuditLog(this.db, {
        actorUserId,
        action: "AUTH_LOGOUT",
        entityType: "user",
        entityId: actorUserId,
      });
    }
  }

  public async logoutAll(userId: string): Promise<void> {
    await this.db
      .update(authRefreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(authRefreshTokens.userId, userId), isNull(authRefreshTokens.revokedAt)));

    await recordAuditLog(this.db, {
      actorUserId: userId,
      action: "AUTH_LOGOUT_ALL",
      entityType: "user",
      entityId: userId,
    });
  }

  public async changePassword(params: {
    userId: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<{ tokens: AuthTokensDto }> {
    const found = await this.db.select().from(users).where(eq(users.id, params.userId)).limit(1);
    const user = found[0];
    if (!user || user.status !== "ACTIVE") {
      throw AppError.unauthorized("ACCOUNT_INACTIVE", "Compte inactif.");
    }

    const ok = await verifyPassword(user.passwordHash, params.currentPassword);
    if (!ok) {
      throw AppError.badRequest("WRONG_CURRENT_PASSWORD", "Le mot de passe actuel est incorrect.");
    }

    const newHash = await hashPassword(params.newPassword);
    await this.db
      .update(users)
      .set({ passwordHash: newHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await this.logoutAll(user.id);
    const tokens = await this.issueTokenPair(user.id, user.isSuperAdmin);

    await recordAuditLog(this.db, {
      actorUserId: user.id,
      action: "AUTH_PASSWORD_CHANGED",
      entityType: "user",
      entityId: user.id,
      severity: "SECURITY",
    });

    return { tokens };
  }

  /** Indique s'il n'existe encore aucun compte super administrateur (première installation). */
  public async getSetupStatus(): Promise<{ needsSetup: boolean }> {
    const existing = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.isSuperAdmin, true))
      .limit(1);
    return { needsSetup: existing.length === 0 };
  }

  /**
   * Crée le tout premier compte super administrateur et ouvre sa session.
   * Autorisé uniquement tant qu'aucun compte super administrateur n'existe.
   * Un verrou consultatif PostgreSQL sérialise les requêtes concurrentes.
   */
  public async setupFirstSuperAdmin(params: {
    fullName: string;
    email: string;
    password: string;
    deviceLabel?: string;
  }): Promise<{ user: AuthUserDto; tokens: AuthTokensDto }> {
    const email = normalizeEmail(params.email);
    const passwordHash = await hashPassword(params.password);

    const created = await this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fideli_superadmin_setup'))`);

      const existingSuperAdmin = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.isSuperAdmin, true))
        .limit(1);
      if (existingSuperAdmin.length > 0) {
        throw AppError.conflict(
          "SETUP_ALREADY_COMPLETED",
          "Un compte super administrateur existe déjà. Connectez-vous avec vos identifiants."
        );
      }

      const emailTaken = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (emailTaken.length > 0) {
        throw AppError.conflict(
          "EMAIL_ALREADY_USED",
          "Cet email est déjà utilisé par un autre compte. Choisissez un autre email."
        );
      }

      const inserted = await tx
        .insert(users)
        .values({
          email,
          fullName: params.fullName,
          passwordHash,
          isSuperAdmin: true,
          status: "ACTIVE",
          lastLoginAt: new Date(),
        })
        .returning({ id: users.id });
      const user = inserted[0];
      if (!user) {
        throw AppError.internal("USER_CREATE_FAILED", "Impossible de créer le compte super administrateur.");
      }

      await recordAuditLog(tx, {
        actorUserId: user.id,
        action: "AUTH_SUPERADMIN_SETUP",
        entityType: "user",
        entityId: user.id,
        severity: "SECURITY",
      });

      return user;
    });

    const tokens = await this.issueTokenPair(created.id, true, params.deviceLabel);
    return {
      user: await this.buildUserDto(created.id),
      tokens,
    };
  }

  public async buildUserDto(userId: string): Promise<AuthUserDto> {
    const found = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    const user = found[0];
    if (!user) {
      throw AppError.notFound("USER_NOT_FOUND", "Utilisateur introuvable.");
    }

    const membershipRows = await this.db
      .select({
        membershipId: memberships.id,
        salonId: salons.id,
        salonName: salons.name,
        salonStatus: salons.status,
        role: memberships.role,
        status: memberships.status,
      })
      .from(memberships)
      .innerJoin(salons, eq(memberships.salonId, salons.id))
      .where(and(eq(memberships.userId, userId), inArray(memberships.status, ["ACTIVE", "SUSPENDED"])));

    const membershipDtos: AuthMembershipDto[] = membershipRows.map((row) => ({
      membershipId: row.membershipId,
      salonId: row.salonId,
      salonName: row.salonName,
      salonStatus: row.salonStatus,
      role: row.role,
      status: row.status,
    }));

    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phoneE164: user.phoneE164,
      isSuperAdmin: user.isSuperAdmin,
      status: user.status,
      memberships: membershipDtos,
    };
  }
}
