import { and, eq, gte, lt, sql } from "drizzle-orm";
import {
  AppError,
  type CreateAppointmentInput,
  type AppointmentListQuery,
  type AvailableSlotsQuery,
} from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { appointments, clients, memberships, services, users } from "../../db/schema";
import { recordAuditLog } from "../../services/audit.service";

/** Fuseau métier : Africa/Libreville (UTC+1 fixe). */
const SALON_TIMEZONE_OFFSET_MINUTES = 60;

function toSalonDayRange(dateStr: string): { start: Date; end: Date } {
  // dateStr = YYYY-MM-DD. On construit les bornes UTC correspondant à la journée
  // locale Africa/Libreville (UTC+1).
  const parts = dateStr.split("-").map((value) => Number(value));
  const year = parts[0] ?? 1970;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const localStartMs = Date.UTC(year, month - 1, day, 0, 0, 0) - SALON_TIMEZONE_OFFSET_MINUTES * 60 * 1000;
  const localEndMs = localStartMs + 24 * 60 * 60 * 1000;
  return { start: new Date(localStartMs), end: new Date(localEndMs) };
}

function parseHourMinutes(time: string): { hour: number; minute: number } {
  const parts = time.split(":").map((value) => Number(value));
  return { hour: parts[0] ?? 0, minute: parts[1] ?? 0 };
}

export class AppointmentsService {
  public constructor(private readonly db: AppDatabase) {}

  public async list(salonId: string, query: AppointmentListQuery) {
    const offset = (query.page - 1) * query.limit;
    const conditions = [eq(appointments.salonId, salonId)];
    if (query.clientId) conditions.push(eq(appointments.clientId, query.clientId));
    if (query.assignedMembershipId) {
      conditions.push(eq(appointments.assignedMembershipId, query.assignedMembershipId));
    }
    if (query.status) conditions.push(eq(appointments.status, query.status));
    if (query.date) {
      const { start, end } = toSalonDayRange(query.date);
      conditions.push(gte(appointments.startsAt, start));
      conditions.push(lt(appointments.startsAt, end));
    }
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
          employee: {
            membershipId: memberships.id,
            fullName: users.fullName,
            role: memberships.role,
          },
        })
        .from(appointments)
        .innerJoin(clients, eq(appointments.clientId, clients.id))
        .leftJoin(services, eq(appointments.serviceId, services.id))
        .leftJoin(memberships, eq(appointments.assignedMembershipId, memberships.id))
        .leftJoin(users, eq(memberships.userId, users.id))
        .where(whereClause)
        .orderBy(appointments.startsAt)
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
        employee: row.employee.fullName
          ? { membershipId: row.employee.membershipId, fullName: row.employee.fullName, role: row.employee.role }
          : null,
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

    if (input.assignedMembershipId) {
      const membershipRows = await this.db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.id, input.assignedMembershipId), eq(memberships.salonId, salonId)))
        .limit(1);
      if (!membershipRows[0]) {
        throw AppError.notFound("MEMBER_NOT_FOUND", "Employé introuvable dans ce salon.");
      }
    }

    // Prévention des chevauchements pour le même employé (ou sans employé : même client).
    await this.assertNotOverlapping(salonId, input);

    const inserted = await this.db
      .insert(appointments)
      .values({
        salonId,
        clientId: input.clientId,
        serviceId: input.serviceId ?? null,
        assignedMembershipId: input.assignedMembershipId ?? null,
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
      metadata: {
        clientId: input.clientId,
        startsAt: input.startsAt,
        assignedMembershipId: input.assignedMembershipId ?? null,
      },
    });

    return created;
  }

  /** Refuse deux rendez-vous qui se chevauchent pour un même employé. */
  private async assertNotOverlapping(
    salonId: string,
    input: Pick<CreateAppointmentInput, "assignedMembershipId" | "startsAt" | "endsAt">
  ): Promise<void> {
    const end = input.endsAt ?? new Date(input.startsAt.getTime() + 30 * 60 * 1000);
    if (!input.assignedMembershipId) return;

    const conflicting = await this.db
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.salonId, salonId),
          eq(appointments.assignedMembershipId, input.assignedMembershipId),
          sql`${appointments.status} <> 'CANCELLED'`,
          sql`${appointments.startsAt} < ${end}`,
          sql`COALESCE(${appointments.endsAt}, ${appointments.startsAt} + interval '30 minutes') > ${input.startsAt}`
        )
      )
      .limit(1);

    if (conflicting[0]) {
      throw AppError.conflict(
        "APPOINTMENT_OVERLAP",
        "Ce créneau chevauche un autre rendez-vous de cet employé."
      );
    }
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
      metadata: { status, previousStatus: appointment.status },
    });

    return updated;
  }

  /**
   * Calcule les créneaux disponibles pour une journée donnée.
   * Retourne la liste des créneaux (début/fin) avec leur disponibilité.
   */
  public async availableSlots(salonId: string, query: AvailableSlotsQuery) {
    const { start, end } = toSalonDayRange(query.date);

    // Rendez-vous existants (non annulés) pour la journée, filtrés par employé si fourni.
    const conditions = [
      eq(appointments.salonId, salonId),
      sql`${appointments.status} <> 'CANCELLED'`,
      gte(appointments.startsAt, start),
      lt(appointments.startsAt, end),
    ];
    if (query.assignedMembershipId) {
      conditions.push(eq(appointments.assignedMembershipId, query.assignedMembershipId));
    }

    const busyRows = await this.db
      .select({
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
      })
      .from(appointments)
      .where(and(...conditions));

    // Construit la grille de créneaux.
    // `start` est déjà l'instant UTC du minuit local (Africa/Libreville) : pour obtenir
    // l'instant UTC de H h M locales, on ajoute simplement H h M à `start` (aucun
    // décalage supplémentaire à appliquer).
    const open = parseHourMinutes(query.openTime);
    const close = parseHourMinutes(query.closeTime);
    const openMs = start.getTime() + (open.hour * 60 + open.minute) * 60 * 1000;
    const closeMs = start.getTime() + (close.hour * 60 + close.minute) * 60 * 1000;
    const slotMs = query.slotMinutes * 60 * 1000;

    const slots: Array<{ start: string; end: string; available: boolean }> = [];
    for (let slotStart = openMs; slotStart + slotMs <= closeMs; slotStart += slotMs) {
      const slotEnd = slotStart + slotMs;
      const slotStartDate = new Date(slotStart);
      const slotEndDate = new Date(slotEnd);
      const isBusy = busyRows.some((busy) => {
        const busyStart = busy.startsAt.getTime();
        const busyEnd = busy.endsAt?.getTime() ?? busyStart + 30 * 60 * 1000;
        return busyStart < slotEnd && busyEnd > slotStart;
      });
      slots.push({
        start: slotStartDate.toISOString(),
        end: slotEndDate.toISOString(),
        available: !isBusy,
      });
    }

    return { date: query.date, slotMinutes: query.slotMinutes, slots };
  }
}
