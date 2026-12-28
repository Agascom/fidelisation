import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig, type QueryResult, type QueryResultRow } from "pg";
import { AppError } from "@fideli/shared";
import * as schema from "../db/schema";
import { logger } from "../utils/logger";

export type AppDatabase = NodePgDatabase<typeof schema>;

export interface DatabaseHandle {
  db: AppDatabase;
  pool: Pool;
  close: () => Promise<void>;
}

const TRANSIENT_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "ENOTFOUND",
  "EAI_AGAIN",
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now (démarrage / réveil Postgres)
]);

export function isTransientConnectionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; message?: unknown; cause?: unknown };
  if (typeof candidate.code === "string" && TRANSIENT_ERROR_CODES.has(candidate.code)) {
    return true;
  }
  const message = typeof candidate.message === "string" ? candidate.message : "";
  if (
    /connection timeout|connection terminated|terminating connection|cannot connect now|timeout expired/i.test(
      message
    )
  ) {
    return true;
  }
  if (candidate.cause) {
    return isTransientConnectionError(candidate.cause);
  }
  return false;
}

export function shouldUseSsl(connectionString: string, override?: boolean): boolean {
  if (override !== undefined) return override;
  try {
    const parsed = new URL(connectionString);
    const sslmode = parsed.searchParams.get("sslmode");
    if (sslmode === "disable") return false;
    if (sslmode === "require" || sslmode === "verify-full" || sslmode === "verify-ca") return true;
  } catch {
    // Chaîne non-URL : on applique la règle sécurisée par défaut (SSL requis)
  }
  return true;
}

export function buildPoolConfig(params: {
  connectionString: string;
  max: number;
  connectionTimeoutMillis: number;
  sslRejectUnauthorized?: boolean;
  ssl?: boolean;
}): PoolConfig {
  const useSsl = shouldUseSsl(params.connectionString, params.ssl);
  return {
    connectionString: params.connectionString,
    max: Math.min(params.max, 5),
    connectionTimeoutMillis: params.connectionTimeoutMillis,
    idleTimeoutMillis: 30_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl: useSsl
      ? {
          rejectUnauthorized: params.sslRejectUnauthorized ?? false,
        }
      : false,
  };
}

export function createDatabaseHandle(params: {
  connectionString: string;
  maxConnections?: number;
  connectionTimeoutMillis?: number;
  sslRejectUnauthorized?: boolean;
  ssl?: boolean;
}): DatabaseHandle {
  const poolConfig = buildPoolConfig({
    connectionString: params.connectionString,
    max: params.maxConnections ?? 5,
    connectionTimeoutMillis: params.connectionTimeoutMillis ?? 20_000,
    sslRejectUnauthorized: params.sslRejectUnauthorized ?? false,
    ...(params.ssl !== undefined ? { ssl: params.ssl } : {}),
  });

  const pool = new Pool(poolConfig);

  pool.on("error", (err) => {
    logger.error("Erreur inattendue sur une connexion du pool PostgreSQL", { error: err });
  });

  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    close: async () => {
      await pool.end();
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Vérifie la connexion en base (lecture seule) avec réveil progressif de Neon après inactivité.
 * Une lecture SELECT 1 est sans effet de bord : le réessai est sûr.
 */
export async function pingDatabase(pool: Pool, maxAttempts = 3): Promise<number> {
  const started = Date.now();
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const client = await pool.connect();
      try {
        await client.query("SELECT 1");
        return Date.now() - started;
      } finally {
        client.release();
      }
    } catch (error) {
      lastError = error;
      if (!isTransientConnectionError(error) || attempt === maxAttempts) {
        throw new AppError({
          statusCode: 503,
          code: "DATABASE_UNAVAILABLE",
          message: "La base de données est momentanément indisponible (réveil en cours ou réseau).",
          cause: error,
        });
      }
      logger.warn("Tentative de connexion DB échouée, nouvelle tentative de réveil", {
        attempt,
        maxAttempts,
      });
      await sleep(800 * attempt);
    }
  }

  throw new AppError({
    statusCode: 503,
    code: "DATABASE_UNAVAILABLE",
    message: "La base de données ne répond pas.",
    cause: lastError,
  });
}

/**
 * Exécute une LECTURE SEULE avec retry en cas d'erreur transitoire de connexion.
 * Interdiction explicite de rejeu aveugle d'écriture : ne jamais utiliser pour INSERT/UPDATE/DELETE.
 */
export async function queryReadWithRetry<T extends QueryResultRow>(
  pool: Pool,
  text: string,
  values: readonly unknown[] = [],
  maxAttempts = 3
): Promise<QueryResult<T>> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let client;
    try {
      client = await pool.connect();
    } catch (error) {
      lastError = error;
      if (!isTransientConnectionError(error) || attempt === maxAttempts) {
        throw error;
      }
      await sleep(600 * attempt);
      continue;
    }

    try {
      return await client.query<T>(text, values as unknown[]);
    } catch (error) {
      lastError = error;
      // On ne retente que si la connexion est morte AVANT exécution (aucune ligne reçue sur une connexion rompue à l'ouverture)
      if (!isTransientConnectionError(error) || attempt === maxAttempts) {
        throw error;
      }
      logger.warn("Lecture DB interrompue par une erreur de connexion, réessai", { attempt, maxAttempts });
      client.release(true);
      client = undefined;
      await sleep(600 * attempt);
      continue;
    } finally {
      if (client) {
        client.release();
      }
    }
  }

  throw lastError;
}
