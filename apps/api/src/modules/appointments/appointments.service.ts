import { and, desc, eq, sql } from "drizzle-orm";
import { AppError, type CreateAppointmentInput, type AppointmentListQuery } from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { appointments, clients, services } from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

export class AppointmentsService {
  public constructor(private readonly db: AppDatabase) {}

  public async list(salonId: string, query: AppointmentListQuery) {
    const offset = (query.page - 1) * query.limit;
    const conditions = [eq(appointments.salonId, salonId)];
    if (query.clientId) conditions.push(eq(appointments.clientId, query.clientId));
    if (query.status) conditions.push(eq(appointments.status, query.status));
    const whereClause = and(...conditions);

    const [rows, countRows] = await Promise.all([
      this.db
        .select({
          appointment: appointments,
          client: {
            id: clients.id,
            clientNumber: clients.clientNumber,
            firstName: clients.firstName,
            lastName: clients.lastName,
            phoneE164: clients.phoneE164,
          },
          serviceName: services.name,
        })
        .from(appointments)
        .innerJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(services, eq(appointments.serviceId, services.id))
        .where(whereClause)
        .orderBy(desc(appointments.startsAt))
        .limit(query.limit)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(appointments)
        .where(whereClause),
    ]);

    return {
      data: rows.map((row) => ({
        ...row.appointment,
        client: row.client,
        serviceName: row.serviceName,
      })),
      pagination: { page: query.page, limit: query.limit, total: countRows[0]?.count ?? 0 },
    };
  }

  public async create(salonId: string, input: CreateAppointmentInput, actorUserId: string) {
    const clientRows = await this.db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, input.clientId), eq(clients.salonId, salonId)))
      .limit(1);
    if (!clientRows[0]) {
      throw AppError.notFound("CLIENT_NOT_FOUND", "Client introuvable dans ce salon.");
    }

    if (input.serviceId) {
      const serviceRows = await this.db
        .select({ id: services.id })
        .from(services)
        .where(and(eq(services.id, input.serviceId), eq(services.salonId, salonId)))
        .limit(1);
      if (!serviceRows[0]) {
        throw AppError.notFound("SERVICE_NOT_FOUND", "Prestation introuvable dans ce salon.");
      }
    }

    const inserted = await this.db
      .insert(appointments)
      .values({
        salonId,
        clientId: input.clientId,
        serviceId: input.serviceId ?? null,
        startsAt: input.startsAt,
        endsAt: input.endsAt ?? null,
        status: "BOOKED",
        notes: input.notes ?? null,
      })
      .returning();
    const created = inserted[0];
    if (!created) {
      throw AppError.internal("APPOINTMENT_CREATE_FAILED", "Impossible de créer le rendez-vous.");
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "APPOINTMENT_CREATED",
      entityType: "appointment",
      entityId: created.id,
      metadata: { clientId: input.clientId, startsAt: input.startsAt },
    });

    return created;
  }

  public async getByIdInSalon(salonId: string, appointmentId: string) {
    const rows = await this.db
      .select()
      .from(appointments)
      .where(and(eq(appointments.id, appointmentId), eq(appointments.salonId, salonId)))
      .limit(1);
    const appointment = rows[0];
    if (!appointment) {
      throw AppError.notFound("APPOINTMENT_NOT_FOUND", "Rendez-vous introuvable dans ce salon.");
    }
    return appointment;
  }

  public async updateStatus(
    salonId: string,
    appointmentId: string,
    status: "BOOKED" | "CONFIRMED" | "CANCELLED" | "DONE" | "NO_SHOW",
    actorUserId: string
  ) {
    const appointment = await this.getByIdInSalon(salonId, appointmentId);
    const updatedRows = await this.db
      .update(appointments)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(appointments.id, appointmentId), eq(appointments.salonId, salonId)))
      .returning();
    const updated = updatedRows[0];
    if (!updated) {
      throw AppError.internal("APPOINTMENT_UPDATE_FAILED", "Impossible de mettre à jour le rendez-vous.");
    }

    await recordAuditLog(this.db, {
      salonId,
      actorUserId,
      action: "APPOINTMENT_STATUS_UPDATED",
      entityType: "appointment",
      entityId: appointmentId,
      metadata: { status },
    });

    return updated;
  }
}
