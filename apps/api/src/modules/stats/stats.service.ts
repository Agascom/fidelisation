import { and, desc, eq, sql } from "drizzle-orm";
import { AppError } from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import {
  clients,
  memberships,
  salons,
  services,
  subscriptions,
  visits,
} from "../../db/schema";

export class StatsService {
  public constructor(private readonly db: AppDatabase) {}

  /** Statistiques globales de la plateforme (super admin) */
  public async globalSummary() {
    const [
      salonCount,
      clientCount,
      staffCount,
      visitCount,
      revenueRow,
      activeSubCount,
    ] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(salons),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(clients),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(memberships),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(visits),
      this.db
        .select({
          total: sql<number>`COALESCE(SUM(amount_xaf), 0)::int`,
        })
        .from(visits)
        .where(and(eq(visits.status, "VALIDATED"), eq(visits.isPaid, true))),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(subscriptions)
        .where(eq(subscriptions.status, "ACTIVE")),
    ]);

    return {
      salons: Number(salonCount[0]?.count ?? 0),
      clients: Number(clientCount[0]?.count ?? 0),
      staff: Number(staffCount[0]?.count ?? 0),
      visits: Number(visitCount[0]?.count ?? 0),
      revenueXaf: Number(revenueRow[0]?.total ?? 0),
      activeSubscriptions: Number(activeSubCount[0]?.count ?? 0),
    };
  }

  /** Statistiques par salon (super admin) */
  public async bySalon() {
    const rows = await this.db
      .select({
        salonId: salons.id,
        salonName: salons.name,
        salonStatus: salons.status,
        clientCount: sql<number>`count(distinct ${clients.id})::int`,
        visitCount: sql<number>`count(distinct ${visits.id})::int`,
        revenueXaf: sql<number>`COALESCE(SUM(CASE WHEN ${visits.status} = 'VALIDATED' AND ${visits.isPaid} THEN ${visits.amountXaf} ELSE 0 END), 0)::int`,
      })
      .from(salons)
      .leftJoin(clients, eq(clients.salonId, salons.id))
      .leftJoin(visits, eq(visits.salonId, salons.id))
      .groupBy(salons.id, salons.name, salons.status)
      .orderBy(desc(sql<number>`COALESCE(SUM(CASE WHEN ${visits.status} = 'VALIDATED' AND ${visits.isPaid} THEN ${visits.amountXaf} ELSE 0 END), 0)`));

    return rows.map((row) => ({
      salonId: row.salonId,
      salonName: row.salonName,
      salonStatus: row.salonStatus,
      clientCount: Number(row.clientCount),
      visitCount: Number(row.visitCount),
      revenueXaf: Number(row.revenueXaf),
    }));
  }

  /** Statistiques détaillées d'un salon (gérant ou super admin) */
  public async salonDetail(salonId: string, dateDebut?: Date | null, dateFin?: Date | null) {
    const salon = await this.db
      .select({ id: salons.id, name: salons.name, status: salons.status })
      .from(salons)
      .where(eq(salons.id, salonId))
      .limit(1);
    if (!salon[0]) {
      throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
    }

    const baseVisitConditions = [eq(visits.salonId, salonId), eq(visits.status, "VALIDATED")];
    if (dateDebut) baseVisitConditions.push(sql`${visits.visitedAt} >= ${dateDebut}`);
    if (dateFin) baseVisitConditions.push(sql`${visits.visitedAt} <= ${dateFin}`);
    const visitWhere = and(...baseVisitConditions);

    // CA total
    const revenueRow = await this.db
      .select({
        total: sql<number>`COALESCE(SUM(CASE WHEN ${visits.isPaid} THEN ${visits.amountXaf} ELSE 0 END), 0)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(visits)
      .where(visitWhere);

    // Visites par mois (6 derniers mois)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
    const visitsByMonth = await this.db
      .select({
        month: sql<string>`to_char(${visits.visitedAt}, 'YYYY-MM')`,
        count: sql<number>`count(*)::int`,
        revenue: sql<number>`COALESCE(SUM(CASE WHEN ${visits.isPaid} THEN ${visits.amountXaf} ELSE 0 END), 0)::int`,
      })
      .from(visits)
      .where(
        and(
          eq(visits.salonId, salonId),
          eq(visits.status, "VALIDATED"),
          sql`${visits.visitedAt} >= ${sixMonthsAgo}`
        )
      )
      .groupBy(sql`to_char(${visits.visitedAt}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${visits.visitedAt}, 'YYYY-MM')`);

    // Top services (par nombre de visites)
    const topServices = await this.db
      .select({
        serviceId: services.id,
        serviceName: services.name,
        visitCount: sql<number>`count(*)::int`,
        revenue: sql<number>`COALESCE(SUM(CASE WHEN ${visits.isPaid} THEN ${visits.amountXaf} ELSE 0 END), 0)::int`,
      })
      .from(visits)
      .leftJoin(services, eq(visits.serviceId, services.id))
      .where(
        and(
          eq(visits.salonId, salonId),
          eq(visits.status, "VALIDATED"),
          eq(visits.isPaid, true)
        )
      )
      .groupBy(services.id, services.name)
      .orderBy(desc(sql<number>`count(*)::int`))
      .limit(10);

    // Top clients (par nombre de visites)
    const topClients = await this.db
      .select({
        clientId: clients.id,
        clientNumber: clients.clientNumber,
        firstName: clients.firstName,
        lastName: clients.lastName,
        visitCount: sql<number>`count(*)::int`,
        revenue: sql<number>`COALESCE(SUM(CASE WHEN ${visits.isPaid} THEN ${visits.amountXaf} ELSE 0 END), 0)::int`,
      })
      .from(visits)
      .innerJoin(clients, eq(visits.clientId, clients.id))
      .where(
        and(
          eq(visits.salonId, salonId),
          eq(visits.status, "VALIDATED"),
          eq(visits.isPaid, true)
        )
      )
      .groupBy(clients.id, clients.clientNumber, clients.firstName, clients.lastName)
      .orderBy(desc(sql<number>`count(*)::int`))
      .limit(10);

    // Taux de rétention : clients avec >= 2 visites validées dans le salon
    const clientVisitCounts = await this.db
      .select({
        clientId: visits.clientId,
        visitCount: sql<number>`count(*)::int`,
      })
      .from(visits)
      .where(
        and(
          eq(visits.salonId, salonId),
          eq(visits.status, "VALIDATED")
        )
      )
      .groupBy(visits.clientId);

    const totalClients = clientVisitCounts.length;
    const returningClients = clientVisitCounts.filter(
      (r) => Number(r.visitCount) >= 2
    ).length;

    return {
      salon: salon[0],
      revenueXaf: Number(revenueRow[0]?.total ?? 0),
      visitCount: Number(revenueRow[0]?.count ?? 0),
      visitsByMonth: visitsByMonth.map((r) => ({
        month: r.month,
        count: Number(r.count),
        revenueXaf: Number(r.revenue),
      })),
      topServices: topServices.map((r) => ({
        serviceId: r.serviceId,
        serviceName: r.serviceName,
        visitCount: Number(r.visitCount),
        revenueXaf: Number(r.revenue),
      })),
      topClients: topClients.map((r) => ({
        clientId: r.clientId,
        clientNumber: r.clientNumber,
        firstName: r.firstName,
        lastName: r.lastName,
        visitCount: Number(r.visitCount),
        revenueXaf: Number(r.revenue),
      })),
      retentionRate: totalClients > 0 ? Math.round((returningClients / totalClients) * 100) : 0,
    };
  }
}
