import { and, desc, eq, ilike, sql } from "drizzle-orm";
import {
  AppError,
  normalizeEmail,
  normalizePhoneE164,
  type CreateSalonInput,
  type UpdateSalonInput,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import {
  DEFAULT_SALON_SETTINGS,
  type SalonSettings,
  salons,
  memberships,
  referralTiers,
  subscriptions,
  users,
} from "../../db/schema";
import { hashPassword } from "../../services/password.service";
import { recordAuditLog } from "../../services/audit.service";

export const DEFAULT_REFERRAL_TIERS = [
  { validatedReferralsRequired: 1, benefitValue: 10, sortOrder: 1 },
  { validatedReferralsRequired: 3, benefitValue: 25, sortOrder: 2 },
  { validatedReferralsRequired: 5, benefitValue: 50, sortOrder: 3 },
  { validatedReferralsRequired: 10, benefitValue: 75, sortOrder: 4 },
] as const;

function normalizeOptionalPhone(phone: string | undefined | null): string | null {
  if (!phone) return null;
  const normalized = normalizePhoneE164(phone);
  if (!normalized) {
    throw AppError.badRequest("INVALID_PHONE", "Numéro de téléphone invalide (format gabonais attendu).");
  }
  return normalized;
}

export class SalonsService {
  public constructor(private readonly db: AppDatabase) {}

  public async createSalon(input: CreateSalonInput, actorUserId: string) {
    const phoneE164 = normalizeOptionalPhone(input.phone);

    const slugRows = await this.db.select({ id: salons.id }).from(salons).where(eq(salons.slug, input.slug)).limit(1);
    if (slugRows[0]) {
      throw AppError.conflict("SALON_SLUG_EXISTS", "Ce slug de salon est déjà utilisé.");
    }

    const managerEmail = input.manager ? normalizeEmail(input.manager.email) : undefined;
    const managerPhone = input.manager ? normalizeOptionalPhone(input.manager.phone) : null;

    if (managerEmail) {
      const existingUser = await this.db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, managerEmail))
        .limit(1);
      if (existingUser[0]) {
        throw AppError.conflict("EMAIL_ALREADY_EXISTS", "Un compte existe déjà avec cet email de gérant.");
      }
      if (managerPhone) {
        const existingPhone = await this.db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.phoneE164, managerPhone))
          .limit(1);
        if (existingPhone[0]) {
          throw AppError.conflict("PHONE_ALREADY_EXISTS", "Ce numéro de téléphone est déjà rattaché à un compte.");
        }
      }
    }

    const passwordHash = input.manager ? await hashPassword(input.manager.password) : null;

    return this.db.transaction(async (tx) => {
      const insertedSalons = await tx
        .insert(salons)
        .values({
          name: input.name,
          slug: input.slug,
          phoneE164,
          address: input.address ?? null,
          settingsJson: DEFAULT_SALON_SETTINGS,
          status: "ACTIVE",
        })
        .returning();
      const salon = insertedSalons[0];
      if (!salon) {
        throw AppError.internal("CREATE_SALON_FAILED", "Impossible de créer le salon.");
      }

      // Paliers de parrainage par défaut (modifiables par le gérant en phase 3)
      await tx.insert(referralTiers).values(
        DEFAULT_REFERRAL_TIERS.map((tier) => ({
          salonId: salon.id,
          validatedReferralsRequired: tier.validatedReferralsRequired,
          benefitType: "PERCENT" as const,
          benefitValue: tier.benefitValue,
          serviceScope: "HAIRCUTS",
          maxUsesPerReward: 1,
          validityDays: 30,
          sortOrder: tier.sortOrder,
        }))
      );

      const now = new Date();
      const periodEnd = new Date(now.getTime() + input.trialDays * 24 * 60 * 60 * 1000);
      await tx.insert(subscriptions).values({
        salonId: salon.id,
        planCode: input.subscriptionPlanCode,
        status: input.trialDays > 0 ? "TRIAL" : "ACTIVE",
        periodStart: now,
        periodEnd,
        amountXaf: 0,
        paymentMethodManual: "MANUAL",
        notes: "Abonnement initial créé à l'ouverture du salon",
      });

      let managerUserId: string | null = null;
      if (input.manager && managerEmail && passwordHash) {
        const insertedUsers = await tx
          .insert(users)
          .values({
            email: managerEmail,
            phoneE164: managerPhone,
            passwordHash,
            fullName: input.manager.fullName,
            isSuperAdmin: false,
            status: "ACTIVE",
          })
          .returning({ id: users.id });
        const createdUser = insertedUsers[0];
        if (!createdUser) {
          throw AppError.internal("CREATE_MANAGER_FAILED", "Impossible de créer le compte gérant.");
        }
        managerUserId = createdUser.id;
        await tx.insert(memberships).values({
          salonId: salon.id,
          userId: createdUser.id,
          role: "MANAGER",
          status: "ACTIVE",
        });
      }

      await recordAuditLog(tx, {
        salonId: salon.id,
        actorUserId,
        action: "SALON_CREATED",
        entityType: "salon",
        entityId: salon.id,
        metadata: { slug: salon.slug, managerUserId },
      });

      return salon;
    });
  }

  public async listForAdmin(params: { page: number; limit: number; search?: string; status?: string }) {
    const offset = (params.page - 1) * params.limit;
    const conditions = [];
    if (params.status === "ACTIVE" || params.status === "SUSPENDED") {
      conditions.push(eq(salons.status, params.status));
    }
    if (params.search) {
      conditions.push(ilike(salons.name, `%${params.search}%`));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await this.db
      .select({
        id: salons.id,
        name: salons.name,
        slug: salons.slug,
        phoneE164: salons.phoneE164,
        address: salons.address,
        status: salons.status,
        timezone: salons.timezone,
        createdAt: salons.createdAt,
      })
      .from(salons)
      .where(whereClause)
      .orderBy(desc(salons.createdAt))
      .limit(params.limit)
      .offset(offset);

    const countRows = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(salons)
      .where(whereClause);

    return {
      data: rows,
      pagination: {
        page: params.page,
        limit: params.limit,
        total: countRows[0]?.count ?? 0,
      },
    };
  }

  public async getDetail(salonId: string) {
    const salon = await this.db.query.salons.findFirst({ where: eq(salons.id, salonId) });
    if (!salon) {
      throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
    }
    const latestSubscriptions = await this.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.salonId, salonId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);
    return { salon, subscription: latestSubscriptions[0] ?? null };
  }

  public async updateSalon(params: {
    salonId: string;
    input: UpdateSalonInput;
    actorUserId: string;
    allowStatusChange: boolean;
  }) {
    const { salonId, input, actorUserId, allowStatusChange } = params;
    const existing = await this.db.query.salons.findFirst({ where: eq(salons.id, salonId) });
    if (!existing) {
      throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
    }

    if (input.status !== undefined && !allowStatusChange) {
      throw AppError.forbidden(
        "STATUS_CHANGE_FORBIDDEN",
        "Seul le super administrateur peut suspendre ou réactiver un salon."
      );
    }

    const phoneE164 =
      input.phone !== undefined ? normalizeOptionalPhone(input.phone) : existing.phoneE164;

    const mergedSettings: SalonSettings = input.settings
      ? {
          ...existing.settingsJson,
          ...input.settings,
        }
      : existing.settingsJson;

    const updated = await this.db
      .update(salons)
      .set({
        name: input.name ?? existing.name,
        phoneE164,
        address: input.address !== undefined ? input.address : existing.address,
        status: allowStatusChange && input.status ? input.status : existing.status,
        settingsJson: mergedSettings,
        updatedAt: new Date(),
      })
      .where(eq(salons.id, salonId))
      .returning();

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: input.status && input.status !== existing.status ? `SALON_${input.status}` : "SALON_UPDATED",
      entityType: "salon",
      entityId: salonId,
    });

    return updated[0];
  }

  public async upsertSubscription(params: {
    salonId: string;
    planCode: string;
    status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";
    periodStart?: string;
    periodEnd: string;
    amountXaf?: number;
    paymentMethodManual?: string;
    notes?: string;
    actorUserId: string;
  }) {
    const salon = await this.db.query.salons.findFirst({ where: eq(salons.id, params.salonId) });
    if (!salon) {
      throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
    }

    const inserted = await this.db
      .insert(subscriptions)
      .values({
        salonId: params.salonId,
        planCode: params.planCode,
        status: params.status,
        periodStart: params.periodStart ? new Date(params.periodStart) : new Date(),
        periodEnd: new Date(params.periodEnd),
        amountXaf: params.amountXaf ?? 0,
        paymentMethodManual: params.paymentMethodManual ?? null,
        notes: params.notes ?? null,
      })
      .returning();

    await recordAuditLog(this.db, {
      salonId: params.salonId,
      actorUserId: params.actorUserId,
      action: "SUBSCRIPTION_UPDATED",
      entityType: "subscription",
      entityId: inserted[0]?.id ?? null,
      metadata: { planCode: params.planCode, status: params.status },
    });

    return inserted[0];
  }
}
