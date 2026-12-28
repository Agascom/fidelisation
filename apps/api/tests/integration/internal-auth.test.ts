import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  createCronSecretMiddleware,
  createHmacAuthMiddleware,
} from "../../src/middleware/internal-auth";
import { errorHandler } from "../../src/middleware/error-handler";
import { signInternalPayload } from "../../src/utils/crypto";

describe("Sécurité des routes internes (/internal/cron et HMAC worker)", () => {
  it("protège /internal/cron sans simuler de faux jobs (401 sans secret, 404 authentifié sans job)", async () => {
    const app = express();
    app.use(express.json());
    const cronRouter = express.Router();
    cronRouter.use(createCronSecretMiddleware("cron-secret-de-test-1234567890"));
    app.use("/internal/cron", cronRouter);
    app.use(errorHandler);

    const noSecret = await request(app).post("/internal/cron/relances-inactivite");
    expect(noSecret.status).toBe(401);
    expect(noSecret.body.error.code).toBe("INVALID_CRON_SECRET");

    const badSecret = await request(app)
      .post("/internal/cron/relances-inactivite")
      .set("x-cron-secret", "mauvais-secret");
    expect(badSecret.status).toBe(401);

    const goodSecret = await request(app)
      .post("/internal/cron/relances-inactivite")
      .set("x-cron-secret", "cron-secret-de-test-1234567890");
    // Aucune tâche simulée : 404 honnête tant que le job réel n'est pas implémenté
    expect(goodSecret.status).toBe(404);
  });

  it("authentifie les appels worker par signature HMAC + timestamp anti-rejeu", async () => {
    const secret = "hmac-secret-worker-0123456789abcdef";
    const app = express();
    app.use(
      express.json({
        verify: (req, _res, buf) => {
          (req as express.Request & { rawBody?: string }).rawBody = buf.toString("utf8");
        },
      })
    );
    const router = express.Router();
    router.use(createHmacAuthMiddleware(secret));
    router.post("/heartbeat", (_req, res) => {
      res.status(200).json({ ok: true });
    });
    app.use("/internal/worker", router);
    app.use(errorHandler);

    const body = JSON.stringify({ workerId: "w-1" });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signInternalPayload(secret, timestamp, body);

    const ok = await request(app)
      .post("/internal/worker/heartbeat")
      .set("Content-Type", "application/json")
      .set("x-internal-timestamp", timestamp)
      .set("x-internal-signature", signature)
      .send(body);
    expect(ok.status).toBe(200);

    const tampered = await request(app)
      .post("/internal/worker/heartbeat")
      .set("Content-Type", "application/json")
      .set("x-internal-timestamp", timestamp)
      .set("x-internal-signature", signature)
      .send(JSON.stringify({ workerId: "w-EVIL" }));
    expect(tampered.status).toBe(401);
    expect(tampered.body.error.code).toBe("INVALID_HMAC_SIGNATURE");

    const staleTs = String(Math.floor(Date.now() / 1000) - 3600);
    const staleSig = signInternalPayload(secret, staleTs, body);
    const stale = await request(app)
      .post("/internal/worker/heartbeat")
      .set("Content-Type", "application/json")
      .set("x-internal-timestamp", staleTs)
      .set("x-internal-signature", staleSig)
      .send(body);
    expect(stale.status).toBe(401);
  });
});
