import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { Express } from "express";
import EmbeddedPostgres from "embedded-postgres";
import type { Pool } from "pg";
import request from "supertest";
import type { AuthUserDto } from "@fideli/shared";
import { createApp } from "../../../src/app";
import { createDatabaseHandle, type AppDatabase } from "../../../src/config/db";
import { parseEnv, type AppEnv } from "../../../src/config/env";
import { runMigrations } from "../../../src/db/migrate";
import { seedDatabase } from "../../../src/db/seed/seed";

export const SEED_PASSWORDS = {
  superAdmin: "AdminSeedPass2026!",
  staff: "StaffSeedPass2026!",
};

export const SEED_EMAILS = {
  superAdmin: "admin@fidelisalon.local",
  managerA: "gerant.elegance@example.com",
  employeeA: "employe.elegance@example.com",
  managerB: "gerant.akanda@example.com",
  employeeB: "employe.akanda@example.com",
};

export interface TestBackend {
  app: Express;
  db: AppDatabase;
  pool: Pool;
  env: AppEnv;
  connectionString: string;
  close: () => Promise<void>;
  login: (
    identifier: string,
    password?: string
  ) => Promise<{
    accessToken: string;
    refreshToken: string;
    user: AuthUserDto;
  }>;
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      if (address && typeof address === "object") {
        const port = address.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error("Impossible de déterminer un port libre")));
      }
    });
  });
}

export async function startTestBackend(): Promise<TestBackend> {
  let embedded: EmbeddedPostgres | null = null;
  let dataDir: string | null = null;
  let connectionString: string;
  const externalUrl = process.env.TEST_DATABASE_URL;

  if (externalUrl) {
    if (process.env.ALLOW_DESTRUCTIVE_TEST_DB !== "true") {
      throw new Error(
        "Sécurité : TEST_DATABASE_URL exige ALLOW_DESTRUCTIVE_TEST_DB=true (branche de test jetable uniquement)."
      );
    }
    connectionString = externalUrl;
  } else {
    const port = await getFreePort();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fideli-pg-test-"));
    embedded = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: "postgres",
      password: "postgres_test_pwd",
      port,
      persistent: false,
      initdbFlags: ["--encoding=UTF8", "--locale=C"],
      autoRehydrateSymlinks: true,
      onLog: () => {},
      onError: (err: unknown) => {
        process.stderr.write(`[embedded-postgres] ${String(err)}\n`);
      },
    });
    try {
      await embedded.initialise();
      await embedded.start();
    } catch (error) {
      await embedded.stop().catch(() => undefined);
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
      throw error;
    }
    connectionString = `postgresql://postgres:postgres_test_pwd@127.0.0.1:${port}/postgres?sslmode=disable`;
  }

  const handle = createDatabaseHandle({
    connectionString,
    maxConnections: 5,
    connectionTimeoutMillis: 20_000,
  });

  const cleanupResources = async (): Promise<void> => {
    await handle.close().catch(() => undefined);
    if (embedded) {
      await embedded.stop().catch(() => undefined);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    }
  };

  try {
    // Nettoyage complet du schéma pour une base de test déterministe
    await handle.pool.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await handle.pool.query("DROP SCHEMA public CASCADE");
    await handle.pool.query("CREATE SCHEMA public");

    // Migrations réelles Drizzle, exécutées DEUX fois pour prouver l'idempotence
    await runMigrations(connectionString, 3, {
      ...(externalUrl ? {} : { ssl: false }),
    });
    await runMigrations(connectionString, 3, {
      ...(externalUrl ? {} : { ssl: false }),
    });

    const env = parseEnv({
      NODE_ENV: "test",
      PORT: "3001",
      DATABASE_URL: connectionString,
      DIRECT_URL: connectionString,
      JWT_ACCESS_SECRET: "test_access_secret_0123456789_0123456789_abcdef",
      JWT_REFRESH_SECRET: "test_refresh_secret_0123456789_0123456789_abcd",
      ACCESS_TOKEN_TTL_SECONDS: "900",
      REFRESH_TOKEN_TTL_DAYS: "7",
      CRON_SECRET: "test_cron_secret_0123456789_0123456789_abcdef",
      INTERNAL_HMAC_SECRET: "test_hmac_secret_0123456789_0123456789_abcd",
      CORS_ORIGINS: "http://localhost:5173",
    });

    const app = createApp({ db: handle.db, pool: handle.pool, env });

    // Seed exécuté DEUX fois pour prouver l'idempotence
    const seedOptions = {
      superAdminEmail: SEED_EMAILS.superAdmin,
      superAdminPassword: SEED_PASSWORDS.superAdmin,
      staffPassword: SEED_PASSWORDS.staff,
    };
    await seedDatabase(handle.db, seedOptions);
    await seedDatabase(handle.db, seedOptions);

    const login: TestBackend["login"] = async (identifier, password = SEED_PASSWORDS.staff) => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", "10.20.30.40")
        .send({ identifier, password });
      if (res.status !== 200) {
        throw new Error(
          `Login échoué pour ${identifier}: ${res.status} ${JSON.stringify(res.body)}`
        );
      }
      const body = res.body as {
        user: AuthUserDto;
        tokens: { accessToken: string; refreshToken: string };
      };
      return {
        user: body.user,
        accessToken: body.tokens.accessToken,
        refreshToken: body.tokens.refreshToken,
      };
    };

    return {
      app,
      db: handle.db,
      pool: handle.pool,
      env,
      connectionString,
      login,
      close: cleanupResources,
    };
  } catch (error) {
    await cleanupResources();
    throw error;
  }
}
