import { and, eq, ne } from "drizzle-orm";
import {
  AppError,
  normalizeEmail,
  normalizePhoneE164,
  type CreateMembershipInput,
  type MembershipRole,
  type MembershipStatus,
  type UpdateMembershipInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { memberships, users } from "../../db/schema";
import { hashPassword } from "../../services/password.service";
import { recordAuditLog } from "../../services/audit.service";

export class MembershipsService {
  public constructor(private readonly db: AppDatabase) {}

  public async list(salonId: string) {
    return this.db
      .select({
        id: memberships.id,
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        phoneE164: users.phoneE164,
        role: memberships.role,
        status: memberships.status,
        createdAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(users, eq(memberships.userId, users.id))
      .where(eq(memberships.salonId, salonId));
  }

  public async create(salonId: string, input: CreateMembershipInput, actorUserId: string) {
    const email = normalizeEmail(input.email);
    const phoneE164 = input.phone ? normalizePhoneE164(input.phone) : null;
    if (input.phone && !phoneE164) {
      throw AppError.badRequest("INVALID_PHONE", "Numéro de téléphone invalide.");
    }

    const existingEmail = await this.db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existingEmail[0]) {
      throw AppError.conflict("EMAIL_ALREADY_EXISTS", "Un compte existe déjà avec cet email.");
    }

    const passwordHash = await hashPassword(input.password);

    return this.db.transaction(async (tx) => {
      const insertedUser = await tx
        .insert(users)
        .values({
          email,
          phoneE164,
          passwordHash,
          fullName: input.fullName,
          status: "ACTIVE",
          isSuperAdmin: false,
        })
        .returning({ id: users.id, email: users.email, fullName: users.fullName });

      const user = insertedUser[0];
      if (!user) {
        throw AppError.internal("USER_CREATE_FAILED", "Impossible de créer l'utilisateur.");
      }

      const insertedMembership = await tx
        .insert(memberships)
        .values({
          salonId,
          userId: user.id,
          role: input.role,
          status: "ACTIVE",
        })
        .returning();

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "MEMBERSHIP_CREATED",
        entityType: "membership",
        entityId: insertedMembership[0]?.id ?? null,
        metadata: { role: input.role },
      });

      return { membership: insertedMembership[0], user };
    });
  }

  public async update(params: {
    salonId: string;
    membershipId: string;
    input: UpdateMembershipInput;
    actorUserId: string;
  }) {
    const { salonId, membershipId, input, actorUserId } = params;

    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.id, membershipId), eq(memberships.salonId, salonId)))
        .limit(1)
        .for("update");

      const current = rows[0];
      if (!current) {
        throw AppError.notFound("MEMBERSHIP_NOT_FOUND", "Membre introuvable dans ce salon.");
      }

      const nextRole: MembershipRole = input.role ?? current.role;
      const nextStatus: MembershipStatus = input.status ?? current.status;

      // Protection du dernier gérant actif du salon
      if (
        current.role === "MANAGER" &&
        current.status === "ACTIVE" &&
        (nextRole !== "MANAGER" || nextStatus !== "ACTIVE")
      ) {
        const otherManagers = await tx
          .select({ id: memberships.id })
          .from(memberships)
          .where(
            and(
              eq(memberships.salonId, salonId),
              eq(memberships.role, "MANAGER"),
              eq(memberships.status, "ACTIVE"),
              ne(memberships.id, current.id)
            )
          );
        if (otherManagers.length === 0) {
          throw AppError.conflict(
            "LAST_MANAGER_PROTECTED",
            "Impossible de rétrograder ou suspendre le dernier gérant actif du salon."
          );
        }
      }

      const updated = await tx
        .update(memberships)
        .set({ role: nextRole, status: nextStatus, updatedAt: new Date() })
        .where(eq(memberships.id, current.id))
        .returning();

      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "MEMBERSHIP_UPDATED",
        entityType: "membership",
        entityId: current.id,
        metadata: { role: nextRole, status: nextStatus },
      });

      return updated[0];
    });
  }
}
