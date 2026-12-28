import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { shouldUseSsl } from "../config/db";
import { logger } from "../utils/logger";

function resolveMigrationsFolder(): string {
  const candidates = [
    path.resolve(__dirname, "migrations"),
    path.resolve(process.cwd(), "src/db/migrations"),
    path.resolve(process.cwd(), "apps/api/src/db/migrations"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "meta", "_journal.json"))) {
      return candidate;
    }
  }
  throw new Error(
    `Dossier de migrations introuvable. Chemins testés : ${candidates.join(", ")}`
  );
}

export async function runMigrations(
  connectionString: string,
  maxAttempts = 3,
  options?: { ssl?: boolean }
): Promise<void> {
  const useSsl = shouldUseSsl(connectionString, options?.ssl);
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 30_000,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });

  const db = drizzle(pool);
  const migrationsFolder = resolveMigrationsFolder();

  try {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        logger.info("Exécution des migrations Drizzle (connexion DIRECT_URL)", {
          migrationsFolder,
          attempt,
        });
        await migrate(db, {
          migrationsFolder,
          migrationsSchema: "drizzle",
          migrationsTable: "__drizzle_migrations",
        });
        logger.info("Migrations appliquées avec succès");
        return;
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        if (attempt === maxAttempts) break;
        logger.warn("Migration interrompue, nouvelle tentative (migrations idempotentes)", {
          attempt,
          error: message,
        });
        await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
      }
    }
    throw lastError;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  const directUrl = process.env.DIRECT_URL;
  if (!directUrl) {
    console.error(
      "ERREUR : DIRECT_URL est requise pour lancer les migrations (chaîne directe sans '-pooler', avec sslmode=require)."
    );
    process.exit(1);
  }
  runMigrations(directUrl).catch((error) => {
    console.error("Échec des migrations :", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
