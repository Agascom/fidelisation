import { and, eq, isNull } from "drizzle-orm";
import { setupSuperAdminSchema } from "@fideli/shared";
import type { AppDatabase } from "../config/db";
import { authRefreshTokens, users } from "../db/schema";
import { recordAuditLog } from "./audit.service";
import { hashPassword } from "./password.service";

export interface UpsertSuperAdminInput {
  email: string;
  password: string;
  fullName?: string;
}

export interface UpsertSuperAdminResult {
  userId: string;
  email: string;
  fullName: string;
  created: boolean;
}

/**
 * Crée un compte super administrateur, ou met à jour le compte existant
 * (mot de passe réinitialisé, rôle super admin rétabli, sessions révoquées).
 * Utilisé par la commande `pnpm superadmin` pour créer ou récupérer l'accès.
 */
export async function upsertSuperAdmin(
  db: AppDatabase,
  input: UpsertSuperAdminInput
): Promise<UpsertSuperAdminResult> {
  const parsed = setupSuperAdminSchema.safeParse({
    fullName: input.fullName?.trim() ? input.fullName : "Super Admin",
    email: input.email,
    password: input.password,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(issue ? issue.message : "Informations invalides.");
  }

  const { email, password, fullName } = parsed.data;
  const normalizedFullName = fullName.trim();
  const passwordHash = await hashPassword(password);
  const now = new Date();

  const existingRows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const existing = existingRows[0];

  if (existing) {
    const nextFullName = input.fullName?.trim() ? normalizedFullName : existing.fullName;
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          passwordHash,
          fullName: nextFullName,
          isSuperAdmin: true,
          status: "ACTIVE",
          updatedAt: now,
        })
        .where(eq(users.id, existing.id));

      await tx
        .update(authRefreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(authRefreshTokens.userId, existing.id), isNull(authRefreshTokens.revokedAt)));

      await recordAuditLog(tx, {
        actorUserId: existing.id,
        action: "SUPERADMIN_CLI_UPSERT",
        entityType: "user",
        entityId: existing.id,
        severity: "SECURITY",
        metadata: { created: false, promoted: !existing.isSuperAdmin },
      });
    });

    return { userId: existing.id, email, fullName: nextFullName, created: false };
  }

  const inserted = await db
    .insert(users)
    .values({
      email,
      fullName: normalizedFullName,
      passwordHash,
      isSuperAdmin: true,
      status: "ACTIVE",
    })
    .returning({ id: users.id });
  const user = inserted[0];
  if (!user) {
    throw new Error("Impossible de créer le compte super administrateur.");
  }

  await recordAuditLog(db, {
    actorUserId: user.id,
    action: "SUPERADMIN_CLI_UPSERT",
    entityType: "user",
    entityId: user.id,
    severity: "SECURITY",
    metadata: { created: true },
  });

  return { userId: user.id, email, fullName: normalizedFullName, created: true };
}
