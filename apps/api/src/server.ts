import "./types/express-augmentation";
import "dotenv/config";
import type { Server } from "node:http";
import { createApp } from "./app";
import { createDatabaseHandle, pingDatabase } from "./config/db";
import { parseEnv } from "./config/env";
import { logger } from "./utils/logger";

async function bootstrap(): Promise<void> {
  const env = parseEnv(process.env);
  const dbHandle = createDatabaseHandle({
    connectionString: env.DATABASE_URL,
    maxConnections: env.DB_POOL_MAX,
    connectionTimeoutMillis: env.DB_CONNECTION_TIMEOUT_MS,
    sslRejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED,
  });

  // Préchauffe / réveille Neon dès le démarrage sans empêcher l'écoute HTTP si la DB dort
  pingDatabase(dbHandle.pool, env.DB_WAKE_MAX_ATTEMPTS).catch((err) => {
    logger.warn("Base non joignable immédiatement au démarrage (réveil Neon en cours ?)", {
      error: err instanceof Error ? err.message : String(err),
    });
  });

  const app = createApp({ db: dbHandle.db, pool: dbHandle.pool, env });

  // Contrainte Hostinger impérative : lire directement process.env.PORT
  const port = process.env.PORT ? Number(process.env.PORT) : env.PORT;

  const server: Server = app.listen(port, "0.0.0.0", (error?: Error) => {
    if (error) {
      logger.error("Échec du démarrage de l'écoute HTTP", { error });
      process.exit(1);
    }
    logger.info("Serveur API démarré", { port, brand: env.BRAND_NAME, env: env.NODE_ENV });
  });

  const shutdown = (signal: string) => {
    logger.info("Arrêt gracieux demandé", { signal });
    server.close(async () => {
      await dbHandle.close();
      process.exit(0);
    });
    // Filet de sécurité sous la limite de 120 s
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

bootstrap().catch((error) => {
  logger.error("Erreur fatale au démarrage", { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
