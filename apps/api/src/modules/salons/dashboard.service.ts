import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { AppDatabase } from "../../config/db";
import { appointments, clients, memberships, visits } from "../../db/schema";

/**
 * Calcul du début et de la fin du jour civil à Libreville (UTC+1 fixe, sans heure d'été).
 */
export function getLibrevilleDayBounds(now: Date): { startUtc: Date; endUtc: Date } {
  const offsetMs = 60 * 60 * 1000; // Africa/Libreville = UTC+1
  const local = new Date(now.getTime() + offsetMs);
  const localMidnightAsUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 0, 0, 0, 0);
  const startUtc = new Date(localMidnightAsUtc - offsetMs);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return { startUtc, endUtc };
}

export async function getSalonDashboardSummary(db: AppDatabase, salonId: string) {
  const { startUtc, endUtc } = getLibrevilleDayBounds(new Date());

  const activeClients = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(clients)
    .where(and(eq(clients.salonId, salonId), eq(clients.status, "ACTIVE")));

  const activeStaff = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(memberships)
    .where(and(eq(memberships.salonId, salonId), eq(memberships.status, "ACTIVE")));

  const visitsToday = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(visits)
    .where(
      and(
        eq(visits.salonId, salonId),
        eq(visits.status, "VALIDATED"),
        gte(visits.visitedAt, startUtc),
        lt(visits.visitedAt, endUtc)
      )
    );

  const appointmentsToday = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(appointments)
    .where(
      and(
        eq(appointments.salonId, salonId),
        gte(appointments.startsAt, startUtc),
        lt(appointments.startsAt, endUtc),
        sql`${appointments.status} NOT IN ('CANCELLED', 'NO_SHOW')`
      )
    );

  return {
    salonId,
    visitsToday: visitsToday[0]?.count ?? 0,
    appointmentsToday: appointmentsToday[0]?.count ?? 0,
    activeClients: activeClients[0]?.count ?? 0,
    activeStaff: activeStaff[0]?.count ?? 0,
    dayStartUtc: startUtc.toISOString(),
    dayEndUtc: endUtc.toISOString(),
  };
}
