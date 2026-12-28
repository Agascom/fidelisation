import type { AppDatabase } from "../config/db";
import { auditLogs } from "../db/schema";

export type DbTx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];
export type DbExecutor = AppDatabase | DbTx;

export interface AuditLogInput {
  salonId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  severity?: "INFO" | "WARN" | "SECURITY";
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(executor: DbExecutor, entry: AuditLogInput): Promise<void> {
  await executor.insert(auditLogs).values({
    salonId: entry.salonId ?? null,
    actorUserId: entry.actorUserId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    severity: entry.severity ?? "INFO",
    metadataJson: entry.metadata ?? null,
  });
}
