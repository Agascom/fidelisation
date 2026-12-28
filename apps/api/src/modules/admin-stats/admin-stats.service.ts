import { eq, sql } from "drizzle-orm";
import { AppError } from "@fideli/shared";
import type { AppDatabase } from "../../config/db";
import { clients, memberships, salons, subscriptions, visits } from "../../db/schema";

export class AdminStatsService {
  public constructor(private readonly db: AppDatabase) {}

  /** Statistiques globales (super admin uniquement) */
  public async globalSummary() {
    const [salonCount, clientCount, staffCount, visitCount, subscriptionCount] =
      await Promise.all([
        this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(salons)
          .then((r) => Number(r[0]?.count ?? 0)),
        this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(clients)
          .then((r) => Number(r[0]?.count ?? 0)),
        this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(memberships)
          .then((r) => Number(r[0]?.count ?? 0)),
        this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(visits)
          .then((r) => Number(r[0]?.count ?? 0)),
        this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(subscriptions)
          .then((r) => Number(r[0]?.count ?? 0)),
      ]);

    return {
      salons: salonCount,
      clients: clientCount,
      staff: staffCount,
      visits: visitCount,
      subscriptions: subscriptionCount,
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
      })
      .from(salons)
      .leftJoin(clients, eq(clients.salonId, salons.id))
      .leftJoin(visits, eq(visits.salonId, salons.id))
      .groupBy(salons.id, salons.name, salons.status)
      .orderBy(salons.name);

    return rows.map((row) => ({
      salonId: row.salonId,
      salonName: row.salonName,
      salonStatus: row.salonStatus,
      clientCount: Number(row.clientCount),
      visitCount: Number(row.visitCount),
    }));
  }

  /** Vérifier qu'un salon existe (super admin) */
  public async ensureSalonExists(salonId: string) {
    const rows = await this.db
      .select({ id: salons.id })
      .from(salons)
      .where(eq(salons.id, salonId))
      .limit(1);
    if (!rows[0]) {
      throw AppError.notFound("SALON_NOT_FOUND", "Salon introuvable.");
    }
    return rows[0];
  }
}
