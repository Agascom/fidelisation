import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { SEED_EMAILS, SEED_PASSWORDS, startTestBackend, type TestBackend } from "./helpers/test-env";

describe("Authentification, rotation refresh token et sécurité de session", () => {
  let ctx: TestBackend;

  beforeAll(async () => {
    ctx = await startTestBackend();
  }, 180_000);

  afterAll(async () => {
    if (ctx) await ctx.close();
  }, 60_000);

  it("expose /health sans toucher à la base et /health/db avec succès", async () => {
    const health = await request(ctx.app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.brand).toBe("FideliSalon");

    const healthDb = await request(ctx.app).get("/health/db");
    expect(healthDb.status).toBe(200);
    expect(healthDb.body.database).toBe("up");
  });

  it("refuse les identifiants incorrects avec un message français et code anglais", async () => {
    const res = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ identifier: SEED_EMAILS.managerA, password: "mauvais-mot-de-passe" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(res.body.error.message).toBeTruthy();
  });

  it("permet la connexion par téléphone normalisé (format local gabonais)", async () => {
    const res = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ identifier: "066 10 00 02", password: SEED_PASSWORDS.staff });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(SEED_EMAILS.managerA);
    expect(res.body.tokens.accessToken).toBeTruthy();
  });

  it("gère /me, rotation du refresh token et détection de rejeu (révocation de la famille)", async () => {
    const session = await ctx.login(SEED_EMAILS.managerA);
    // Deuxième appareil (famille de jetons distincte) du même utilisateur
    const otherDevice = await ctx.login(SEED_EMAILS.managerA);

    const me = await request(ctx.app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${session.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(SEED_EMAILS.managerA);
    expect(me.body.user.memberships).toHaveLength(1);

    // Rotation valide
    const rotated = await request(ctx.app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: session.refreshToken });
    expect(rotated.status).toBe(200);
    expect(rotated.body.tokens.refreshToken).not.toBe(session.refreshToken);

    // Le nouveau jeton fonctionne une première fois
    const rotated2 = await request(ctx.app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: rotated.body.tokens.refreshToken });
    expect(rotated2.status).toBe(200);

    // Rejeu de l'ANCIEN jeton déjà consommé -> détection de vol, révocation de toute la famille
    const reuse = await request(ctx.app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: session.refreshToken });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe("REFRESH_TOKEN_REUSED");

    // Même le dernier jeton légitime de CETTE famille est désormais révoqué (protection anti-vol)
    const afterReuse = await request(ctx.app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: rotated2.body.tokens.refreshToken });
    expect(afterReuse.status).toBe(401);

    // L'AUTRE appareil (autre famille) de la même personne n'est PAS déconnecté
    const otherDeviceRefresh = await request(ctx.app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: otherDevice.refreshToken });
    expect(otherDeviceRefresh.status).toBe(200);
  });

  it("révoque la session au logout et refuse un access token invalide", async () => {
    const session = await ctx.login(SEED_EMAILS.employeeA);

    const badMe = await request(ctx.app)
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer token-invalide");
    expect(badMe.status).toBe(401);

    const logout = await request(ctx.app)
      .post("/api/v1/auth/logout")
      .send({ refreshToken: session.refreshToken });
    expect(logout.status).toBe(200);

    const refreshAfterLogout = await request(ctx.app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: session.refreshToken });
    expect(refreshAfterLogout.status).toBe(401);
  });

  it("change le mot de passe, révoque les anciennes sessions et permet de se reconnecter", async () => {
    // Crée un employé dédié via le gérant A pour ne pas affecter les autres tests
    const managerSession = await ctx.login(SEED_EMAILS.managerA);
    const salonAId = managerSession.user.memberships[0]!.salonId;
    const email = "employe.pwd.test@example.com";
    const initialPwd = "InitialPass2026!";

    const created = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/memberships`)
      .set("Authorization", `Bearer ${managerSession.accessToken}`)
      .send({
        fullName: "Test Mot de Passe",
        email,
        password: initialPwd,
        role: "EMPLOYEE",
      });
    expect(created.status).toBe(201);

    const s1 = await ctx.login(email, initialPwd);
    const s2 = await ctx.login(email, initialPwd);

    const change = await request(ctx.app)
      .post("/api/v1/auth/password/change")
      .set("Authorization", `Bearer ${s1.accessToken}`)
      .send({ currentPassword: initialPwd, newPassword: "NouveauMotDePasse2026!" });
    expect(change.status).toBe(200);

    // s2 a été révoqué
    const refreshS2 = await request(ctx.app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: s2.refreshToken });
    expect(refreshS2.status).toBe(401);

    // Ancien mot de passe refusé, nouveau accepté
    const oldLogin = await request(ctx.app)
      .post("/api/v1/auth/login")
      .send({ identifier: email, password: initialPwd });
    expect(oldLogin.status).toBe(401);

    const newLogin = await ctx.login(email, "NouveauMotDePasse2026!");
    expect(newLogin.user.email).toBe(email);
  });
});
