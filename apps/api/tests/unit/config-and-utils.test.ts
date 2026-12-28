import { describe, expect, it } from "vitest";
import {
  buildPoolConfig,
  isTransientConnectionError,
  shouldUseSsl,
} from "../../src/config/db";
import { parseEnv } from "../../src/config/env";
import { getLibrevilleDayBounds } from "../../src/modules/salons/dashboard.service";
import {
  hashRefreshToken,
  signAccessToken,
  verifyAccessTokenJwt,
} from "../../src/services/token.service";
import {
  safeEqual,
  signInternalPayload,
  verifyInternalSignature,
} from "../../src/utils/crypto";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://user:pass@ep-test-pooler.eu-central-1.aws.neon.tech/db?sslmode=require",
  JWT_ACCESS_SECRET: "a".repeat(40),
  JWT_REFRESH_SECRET: "b".repeat(40),
  CRON_SECRET: "c".repeat(40),
  INTERNAL_HMAC_SECRET: "d".repeat(40),
  CORS_ORIGINS: "http://localhost:5173",
};

describe("Configuration environnement et pool DB", () => {
  it("plafonne le pool à 5 connexions maximum (contrainte Hostinger)", () => {
    const cfg = buildPoolConfig({
      connectionString: baseEnv.DATABASE_URL,
      max: 50,
      connectionTimeoutMillis: 20_000,
    });
    expect(cfg.max).toBe(5);
    expect(cfg.ssl).toMatchObject({ rejectUnauthorized: false });
  });

  it("active SSL par défaut et désactive uniquement si explicitement demandé / sslmode=disable", () => {
    expect(shouldUseSsl(baseEnv.DATABASE_URL)).toBe(true);
    expect(shouldUseSsl("postgresql://u:p@host/db")).toBe(true);
    expect(shouldUseSsl("postgresql://u:p@localhost/db?sslmode=disable")).toBe(false);
    expect(shouldUseSsl("postgresql://u:p@localhost/db", true)).toBe(true);
  });

  it("refuse CORS '*' en production et des secrets JWT identiques", () => {
    expect(() =>
      parseEnv({ ...baseEnv, NODE_ENV: "production", CORS_ORIGINS: "*" })
    ).toThrow();
    expect(() =>
      parseEnv({
        ...baseEnv,
        NODE_ENV: "production",
        CORS_ORIGINS: "https://app.example.com",
        JWT_REFRESH_SECRET: baseEnv.JWT_ACCESS_SECRET,
      })
    ).toThrow();
  });

  it("détecte correctement les erreurs transitoires de connexion (réveil Neon)", () => {
    expect(isTransientConnectionError({ code: "57P03", message: "the database system is starting up" })).toBe(true);
    expect(isTransientConnectionError(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(isTransientConnectionError({ code: "23505", message: "duplicate key" })).toBe(false);
  });
});

describe("Sécurité jetons et HMAC interne", () => {
  it("signe et vérifie un access token avec issuer/audience", () => {
    const token = signAccessToken({ userId: "u-1", isSuperAdmin: false }, baseEnv.JWT_ACCESS_SECRET, 900);
    const payload = verifyAccessTokenJwt(token, baseEnv.JWT_ACCESS_SECRET);
    expect(payload.sub).toBe("u-1");
    expect(payload.isSuperAdmin).toBe(false);
    expect(() => verifyAccessTokenJwt(token, "mauvais-secret-qui-fait-plus-de-32-caracteres!")).toThrow();
  });

  it("hash les refresh tokens de façon déterministe", () => {
    expect(hashRefreshToken("abc")).toBe(hashRefreshToken("abc"));
    expect(hashRefreshToken("abc")).not.toBe("abc");
  });

  it("valide la signature HMAC et rejette un corps modifié ou un timestamp expiré", () => {
    const secret = baseEnv.INTERNAL_HMAC_SECRET;
    const now = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ salonId: "123", action: "ping" });
    const signature = signInternalPayload(secret, now, body);

    expect(verifyInternalSignature({ secret, timestamp: now, rawBody: body, signature })).toBe(true);
    expect(verifyInternalSignature({ secret, timestamp: now, rawBody: body + "x", signature })).toBe(false);

    const oldTimestamp = String(Math.floor(Date.now() / 1000) - 3600);
    const oldSig = signInternalPayload(secret, oldTimestamp, body);
    expect(verifyInternalSignature({ secret, timestamp: oldTimestamp, rawBody: body, signature: oldSig })).toBe(false);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
  });
});

describe("Bornes du jour à Libreville (UTC+1 sans heure d'été)", () => {
  it("convertit minuit Libreville en 23:00 UTC de la veille", () => {
    // 15:00 UTC = 16:00 à Libreville le 15 janvier
    const { startUtc, endUtc } = getLibrevilleDayBounds(new Date("2026-01-15T15:00:00.000Z"));
    expect(startUtc.toISOString()).toBe("2026-01-14T23:00:00.000Z");
    expect(endUtc.toISOString()).toBe("2026-01-15T23:00:00.000Z");
  });
});
