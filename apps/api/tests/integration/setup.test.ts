import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { parseSuperAdminArgs } from "../../src/scripts/superadmin";
import { upsertSuperAdmin } from "../../src/services/superadmin.service";
import { startTestBackend, type TestBackend } from "./helpers/test-env";

describe("Première installation : création du super administrateur", () => {
  let ctx: TestBackend;

  beforeAll(async () => {
    ctx = await startTestBackend();
  }, 180_000);

  afterAll(async () => {
    if (ctx) await ctx.close();
  }, 60_000);

  it("analyse les options de la commande superadmin", () => {
    expect(
      parseSuperAdminArgs(["--email", "a@b.ga", "--password", "secret12345", "--name", "Alice"])
    ).toEqual({ email: "a@b.ga", password: "secret12345", name: "Alice" });
    expect(parseSuperAdminArgs(["--", "--email=a@b.ga", "--password=secret12345"])).toEqual({
      email: "a@b.ga",
      password: "secret12345",
    });
    expect(() => parseSuperAdminArgs(["--inconnu"])).toThrow(/Option inconnue/);
  });

  it("accepte les origines localhost quand l'API est appelée en local, et les refuse à distance", async () => {
    const local = await request(ctx.app)
      .options("/api/v1/auth/setup-status")
      .set("Host", "localhost:3000")
      .set("Origin", "http://localhost:4173")
      .set("Access-Control-Request-Method", "GET");
    expect(local.status).toBe(204);
    expect(local.headers["access-control-allow-origin"]).toBe("http://localhost:4173");

    const remote = await request(ctx.app)
      .options("/api/v1/auth/setup-status")
      .set("Host", "api.exemple.ga")
      .set("Origin", "http://localhost:4173")
      .set("Access-Control-Request-Method", "GET");
    expect(remote.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("signale qu'aucune installation n'est nécessaire quand un super admin existe", async () => {
    const status = await request(ctx.app).get("/api/v1/auth/setup-status");
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ needsSetup: false });

    const res = await request(ctx.app).post("/api/v1/auth/setup").send({
      fullName: "Intrus",
      email: "intrus@example.com",
      password: "MotDePasseTresLong2026!",
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SETUP_ALREADY_COMPLETED");
  });

  it("crée le premier super administrateur quand aucun n'existe, puis ouvre la session", async () => {
    await ctx.db.update(users).set({ isSuperAdmin: false }).where(eq(users.isSuperAdmin, true));

    const status = await request(ctx.app).get("/api/v1/auth/setup-status");
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ needsSetup: true });

    const invalid = await request(ctx.app).post("/api/v1/auth/setup").send({
      fullName: "A",
      email: "pas-un-email",
      password: "court",
    });
    expect(invalid.status).toBe(400);

    const extraField = await request(ctx.app).post("/api/v1/auth/setup").send({
      fullName: "Premier Admin",
      email: "premier.admin@example.com",
      password: "PremierAdminPass2026!",
      isSuperAdmin: true,
    });
    expect(extraField.status).toBe(400);

    const created = await request(ctx.app).post("/api/v1/auth/setup").send({
      fullName: "Premier Admin",
      email: "Premier.Admin@Example.com",
      password: "PremierAdminPass2026!",
    });
    expect(created.status).toBe(201);
    expect(created.body.user).toMatchObject({
      fullName: "Premier Admin",
      email: "premier.admin@example.com",
      isSuperAdmin: true,
    });
    expect(created.body.tokens.accessToken).toBeTruthy();
    expect(created.body.tokens.refreshToken).toBeTruthy();

    const me = await request(ctx.app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${created.body.tokens.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("premier.admin@example.com");

    const adminStats = await request(ctx.app)
      .get("/api/v1/admin/stats/global")
      .set("Authorization", `Bearer ${created.body.tokens.accessToken}`);
    expect(adminStats.status).toBe(200);

    const again = await request(ctx.app).get("/api/v1/auth/setup-status");
    expect(again.body).toEqual({ needsSetup: false });

    const second = await request(ctx.app).post("/api/v1/auth/setup").send({
      fullName: "Deuxième Admin",
      email: "deuxieme.admin@example.com",
      password: "DeuxiemeAdminPass2026!",
    });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("SETUP_ALREADY_COMPLETED");

    const login = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ identifier: "premier.admin@example.com", password: "PremierAdminPass2026!" });
    expect(login.status).toBe(200);
  });

  it("la commande superadmin crée un compte ou réinitialise un compte existant", async () => {
    const created = await upsertSuperAdmin(ctx.db, {
      email: "cli.admin@example.com",
      password: "CliAdminPass2026!",
      fullName: "Admin CLI",
    });
    expect(created.created).toBe(true);
    expect(created.email).toBe("cli.admin@example.com");

    const firstLogin = await ctx.login("cli.admin@example.com", "CliAdminPass2026!");
    expect(firstLogin.user.isSuperAdmin).toBe(true);

    const updated = await upsertSuperAdmin(ctx.db, {
      email: "cli.admin@example.com",
      password: "CliAdminPassNouveau2026!",
    });
    expect(updated.created).toBe(false);
    expect(updated.fullName).toBe("Admin CLI");

    // Les sessions précédentes sont révoquées
    const refresh = await request(ctx.app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: firstLogin.refreshToken });
    expect(refresh.status).toBe(401);

    const oldPassword = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ identifier: "cli.admin@example.com", password: "CliAdminPass2026!" });
    expect(oldPassword.status).toBe(401);

    const newLogin = await ctx.login("cli.admin@example.com", "CliAdminPassNouveau2026!");
    expect(newLogin.user.isSuperAdmin).toBe(true);

    await expect(
      upsertSuperAdmin(ctx.db, { email: "cli.admin@example.com", password: "court" })
    ).rejects.toThrow(/10 caractères/);
  });
});
