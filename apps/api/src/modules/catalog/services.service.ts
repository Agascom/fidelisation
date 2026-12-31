import { and, asc, eq } from "drizzle-orm";
import { AppError, type CreateServiceInput, type UpdateServiceInput } from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { services } from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class CatalogServicesService {
  public constructor(private readonly db: AppDatabase) {}

  public async list(salonId: string, includeInactive: boolean) {
    const conditions = [eq(services.salonId, salonId)];
    if (!includeInactive) conditions.push(eq(services.isActive, true));
    return this.db
      .select()
      .from(services)
      .where(and(...conditions))
      .orderBy(asc(services.name));
  }

  public async create(salonId: string, input: CreateServiceInput, actorUserId: string) {
    return this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(services)
        .values({
          salonId,
          name: input.name,
          description: input.description ?? null,
          category: input.category ?? null,
          priceXaf: input.priceXaf,
          durationMinutes: input.durationMinutes ?? null,
          isHaircut: input.isHaircut,
          relanceDelayDays: input.relanceDelayDays ?? null,
        })
        .returning();
      const created = inserted[0];
      if (!created) {
        throw AppError.internal("SERVICE_CREATE_FAILED", "Impossible de créer la prestation.");
      }
      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "SERVICE_CREATED",
        entityType: "service",
        entityId: created.id,
        metadata: { priceXaf: created.priceXaf, isHaircut: created.isHaircut },
      });
      return created;
    });
  }

  public async update(
    salonId: string,
    serviceId: string,
    input: UpdateServiceInput,
    actorUserId: string
  ) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(services)
        .where(and(eq(services.id, serviceId), eq(services.salonId, salonId)))
        .limit(1)
        .for("update");
      if (!rows[0]) {
        throw AppError.notFound("SERVICE_NOT_FOUND", "Prestation introuvable dans ce salon.");
      }
      const updatedRows = await tx
        .update(services)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.priceXaf !== undefined ? { priceXaf: input.priceXaf } : {}),
          ...(input.durationMinutes !== undefined
            ? { durationMinutes: input.durationMinutes }
            : {}),
          ...(input.isHaircut !== undefined ? { isHaircut: input.isHaircut } : {}),
          ...(input.relanceDelayDays !== undefined
            ? { relanceDelayDays: input.relanceDelayDays }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(services.id, serviceId), eq(services.salonId, salonId)))
        .returning();
      const updated = updatedRows[0];
      if (!updated) {
        throw AppError.internal("SERVICE_UPDATE_FAILED", "Impossible de modifier la prestation.");
      }
      await recordAuditLog(tx, {
        salonId,
        actorUserId,
        action: "SERVICE_UPDATED",
        entityType: "service",
        entityId: serviceId,
        metadata: { isActive: updated.isActive, priceXaf: updated.priceXaf },
      });
      return updated;
    });
  }
}
