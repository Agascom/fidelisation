import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { SEED_EMAILS, startTestBackend, type TestBackend } from "./helpers/test-env";

const DAY_MS = 24 * 60 * 60 * 1000;

interface IssuedCard {
  publicToken: string;
  cardUrl: string;
}

interface Row {
  [key: string]: unknown;
}

describe("Forfaits prépayés (cartes d'abonnement) : catalogue, décompte, gestes, relances", () => {
  let ctx: TestBackend;
  let salonAId: string;
  let salonBId: string;
  let tokenManagerA: string;
  let tokenEmployeeA: string;
  let tokenManagerB: string;
  let serviceAId: string;
  let serviceA2Id: string;
  let planUnlimitedId: string;
  let planServiceId: string;
  let planDuoId: string;
  let planBId: string;
  let phoneSeq = 0;

  const baseA = (): string => `/api/v1/salons/${salonAId}`;
  const baseB = (): string => `/api/v1/salons/${salonBId}`;

  const nextPhone = (): string => {
    phoneSeq += 1;
    return `066${String(700000 + phoneSeq)}`;
  };

  const createClient = async (
    base: string,
    token: string,
    firstName: string,
    extra: Record<string, unknown> = {}
  ): Promise<{ clientId: string; cards: IssuedCard[] }> => {
    const res = await request(ctx.app)
      .post(`${base}/clients`)
      .set("Authorization", `Bearer ${token}`)
      .send({ firstName, phone: nextPhone(), consentService: true, ...extra });
    expect(res.status).toBe(201);
    return {
      clientId: res.body.client.id as string,
      cards: (res.body.cards ?? []) as IssuedCard[],
    };
  };

  const createPlan = async (overrides: Record<string, unknown> = {}): Promise<Row> => {
    const res = await request(ctx.app)
      .post(`${baseA()}/pass-plans`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({
        name: `Forfait test ${phoneSeq}`,
        sessionLabel: "séance",
        sessionCount: 5,
        validityDays: 30,
        priceXaf: 20000,
        ...overrides,
      });
    expect(res.status).toBe(201);
    return res.body.plan as Row;
  };

  const purchase = async (
    base: string,
    clientId: string,
    token: string,
    body: Record<string, unknown>
  ) => {
    return request(ctx.app)
      .post(`${base}/clients/${clientId}/passes`)
      .set("Authorization", `Bearer ${token}`)
      .send(body);
  };

  const getPass = async (base: string, clientId: string, passId: string, token: string): Promise<Row> => {
    const res = await request(ctx.app)
      .get(`${base}/clients/${clientId}/passes/${passId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    return res.body.pass as Row;
  };

  beforeAll(async () => {
    ctx = await startTestBackend();

    const loginM = await ctx.login(SEED_EMAILS.managerA);
    tokenManagerA = loginM.accessToken;
    salonAId = loginM.user.memberships[0]!.salonId;

    const loginE = await ctx.login(SEED_EMAILS.employeeA);
    tokenEmployeeA = loginE.accessToken;

    const loginB = await ctx.login(SEED_EMAILS.managerB);
    tokenManagerB = loginB.accessToken;
    salonBId = loginB.user.memberships[0]!.salonId;

    const servicesA = await request(ctx.app)
      .get(`${baseA()}/catalog/services`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(servicesA.status).toBe(200);
    serviceAId = servicesA.body.data[0].id as string;

    const service2 = await request(ctx.app)
      .post(`${baseA()}/catalog/services`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ name: "Soin visage test", priceXaf: 8000 });
    expect(service2.status).toBe(201);
    serviceA2Id = service2.body.service.id as string;

    planUnlimitedId = (await createPlan({
      name: "Carte 5 séances",
      sessionCount: 5,
      sessionLabel: "séance",
    })).id as string;

    planServiceId = (await createPlan({
      name: "Carte 10 coupes",
      sessionCount: 10,
      sessionLabel: "coupe",
      validityDays: 90,
      priceXaf: 50000,
      serviceId: serviceAId,
    })).id as string;

    planDuoId = (await createPlan({
      name: "Duo soins",
      sessionCount: 2,
      sessionLabel: "soin",
      validityDays: 30,
      priceXaf: 5000,
    })).id as string;

    const servicesB = await request(ctx.app)
      .get(`${baseB()}/catalog/services`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(servicesB.status).toBe(200);
    const serviceBId = servicesB.body.data[0].id as string;

    const planB = await request(ctx.app)
      .post(`${baseB()}/pass-plans`)
      .set("Authorization", `Bearer ${tokenManagerB}`)
      .send({
        name: "Forfait salon B",
        sessionCount: 3,
        validityDays: 60,
        priceXaf: 15000,
        serviceId: serviceBId,
      });
    expect(planB.status).toBe(201);
    planBId = planB.body.plan.id as string;
  }, 180_000);

  afterAll(async () => {
    if (ctx) await ctx.close();
  }, 60_000);

  it("catalogue : création réservée au gérant, validation Zod, modification et lecture employé", async () => {
    const byEmployee = await request(ctx.app)
      .post(`${baseA()}/pass-plans`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ name: "Interdit", sessionCount: 5, validityDays: 30 });
    expect(byEmployee.status).toBe(403);
    expect(byEmployee.body.error.code).toBe("INSUFFICIENT_ROLE");

    const invalid = await request(ctx.app)
      .post(`${baseA()}/pass-plans`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ name: "Invalide", sessionCount: 0, validityDays: 30 });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");

    const foreignService = await request(ctx.app)
      .post(`${baseA()}/pass-plans`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({
        name: "Service autre salon",
        sessionCount: 5,
        validityDays: 30,
        serviceId: "11111111-1111-4111-8111-111111111111",
      });
    expect(foreignService.status).toBe(404);
    expect(foreignService.body.error.code).toBe("SERVICE_NOT_FOUND");

    const list = await request(ctx.app)
      .get(`${baseA()}/pass-plans`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(list.status).toBe(200);
    const ids = (list.body.data as Row[]).map((p) => p.id);
    expect(ids).toContain(planUnlimitedId);
    expect(ids).toContain(planServiceId);
    expect(ids).not.toContain(planBId);

    const patched = await request(ctx.app)
      .patch(`${baseA()}/pass-plans/${planDuoId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ priceXaf: 6000 });
    expect(patched.status).toBe(200);
    expect(patched.body.plan.priceXaf).toBe(6000);

    const patchByEmployee = await request(ctx.app)
      .patch(`${baseA()}/pass-plans/${planDuoId}`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ priceXaf: 1 });
    expect(patchByEmployee.status).toBe(403);

    // Un forfait désactivé n'apparaît plus par défaut mais reste visible avec includeInactive
    const deactivated = await createPlan({ name: "Forfait retiré", isActive: false });
    const activeList = await request(ctx.app)
      .get(`${baseA()}/pass-plans`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect((activeList.body.data as Row[]).map((p) => p.id)).not.toContain(deactivated.id);
    const allList = await request(ctx.app)
      .get(`${baseA()}/pass-plans?includeInactive=true`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect((allList.body.data as Row[]).map((p) => p.id)).toContain(deactivated.id);
  });

  it("attribution : solde initial, date de fin calculée, mouvement d'achat et plusieurs forfaits par cliente", async () => {
    const { clientId } = await createClient(baseA(), tokenManagerA, "Awa");

    const first = await purchase(baseA(), clientId, tokenEmployeeA, { planId: planUnlimitedId });
    expect(first.status).toBe(201);
    const pass = first.body.pass as Row;
    expect(pass.totalSessions).toBe(5);
    expect(pass.remainingSessions).toBe(5);
    expect(pass.status).toBe("ACTIVE");
    expect(pass.planName).toBe("Carte 5 séances");
    const purchasedAt = new Date(String(pass.purchasedAt)).getTime();
    const expiresAt = new Date(String(pass.expiresAt)).getTime();
    expect(expiresAt - purchasedAt).toBe(30 * DAY_MS);
    expect((first.body.transaction as Row).type).toBe("PURCHASE");
    expect((first.body.transaction as Row).sessionsDelta).toBe(5);
    expect((first.body.transaction as Row).remainingAfter).toBe(5);

    // Une employée peut vendre un forfait, avec un prix personnalisé
    const second = await purchase(baseA(), clientId, tokenEmployeeA, {
      planId: planServiceId,
      priceXaf: 45000,
      notes: "Payé en espèces",
    });
    expect(second.status).toBe(201);
    expect((second.body.pass as Row).priceXaf).toBe(45000);
    expect((second.body.pass as Row).serviceId).toBe(serviceAId);
    expect((second.body.pass as Row).totalSessions).toBe(10);

    const list = await request(ctx.app)
      .get(`${baseA()}/clients/${clientId}/passes`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);

    const salonList = await request(ctx.app)
      .get(`${baseA()}/passes?clientId=${clientId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(salonList.status).toBe(200);
    expect(salonList.body.data).toHaveLength(2);
    expect(salonList.body.pagination.total).toBe(2);

    const detail = await request(ctx.app)
      .get(`${baseA()}/clients/${clientId}/passes/${String(pass.id)}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(detail.status).toBe(200);
    expect((detail.body.transactions as Row[]).map((t) => t.type)).toEqual(["PURCHASE"]);

    const unknownClient = await purchase(baseA(), "11111111-1111-4111-8111-111111111111", tokenManagerA, {
      planId: planUnlimitedId,
    });
    expect(unknownClient.status).toBe(404);
    expect(unknownClient.body.error.code).toBe("CLIENT_NOT_FOUND");

    const unknownPlan = await purchase(baseA(), clientId, tokenManagerA, {
      planId: "11111111-1111-4111-8111-111111111111",
    });
    expect(unknownPlan.status).toBe(404);
    expect(unknownPlan.body.error.code).toBe("PASS_PLAN_NOT_FOUND");

    const badDates = await purchase(baseA(), clientId, tokenManagerA, {
      planId: planUnlimitedId,
      purchasedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() - DAY_MS).toISOString(),
    });
    expect(badDates.status).toBe(400);
    expect(badDates.body.error.code).toBe("INVALID_PASS_DATES");
  });

  it("décompte à la visite : idempotence, contrôle de la prestation et remboursement à l'annulation", async () => {
    const { clientId } = await createClient(baseA(), tokenManagerA, "Brenda");
    const bought = await purchase(baseA(), clientId, tokenManagerA, { planId: planUnlimitedId });
    expect(bought.status).toBe(201);
    const passId = bought.body.pass.id as string;

    const visitedAt = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
    const body = {
      clientId,
      passId,
      serviceId: serviceAId,
      visitedAt,
      idempotencyKey: "pass-visit-key-0001",
    };
    const visit = await request(ctx.app)
      .post(`${baseA()}/visits`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send(body);
    expect(visit.status).toBe(201);
    expect(visit.body.visit.passId).toBe(passId);
    expect(visit.body.pass.remainingSessions).toBe(4);
    expect(visit.body.pass.status).toBe("ACTIVE");
    const visitId = visit.body.visit.id as string;

    // Rejeu idempotent : même visite, même solde
    const replay = await request(ctx.app)
      .post(`${baseA()}/visits`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send(body);
    expect(replay.status).toBe(200);
    expect(replay.body.idempotentReplay).toBe(true);
    expect(replay.body.pass.remainingSessions).toBe(4);
    expect(await getPass(baseA(), clientId, passId, tokenManagerA)).toMatchObject({
      remainingSessions: 4,
    });

    // Annulation de la visite : la séance est restituée et tracée
    const cancel = await request(ctx.app)
      .post(`${baseA()}/visits/${visitId}/cancel`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ reason: "Visite annulée par erreur" });
    expect(cancel.status).toBe(200);
    expect(cancel.body.pass.remainingSessions).toBe(5);
    expect(cancel.body.pass.status).toBe("ACTIVE");

    const detail = await request(ctx.app)
      .get(`${baseA()}/clients/${clientId}/passes/${passId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    const types = (detail.body.transactions as Row[]).map((t) => t.type);
    expect(types).toEqual(["REFUND", "CONSUME", "PURCHASE"]);
    const consumeTx = (detail.body.transactions as Row[]).find((t) => t.type === "CONSUME");
    expect(consumeTx?.visitId).toBe(visitId);
    expect(consumeTx?.sessionsDelta).toBe(-1);

    // Le rejeu d'une visite annulée ne redécompte pas
    const replayCancelled = await request(ctx.app)
      .post(`${baseA()}/visits`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send(body);
    expect(replayCancelled.status).toBe(200);
    expect(await getPass(baseA(), clientId, passId, tokenManagerA)).toMatchObject({
      remainingSessions: 5,
    });

    // Contrôle de la prestation : un forfait lié à une coupe refuse une autre prestation
    const coupe = await purchase(baseA(), clientId, tokenManagerA, { planId: planServiceId });
    expect(coupe.status).toBe(201);
    const coupePassId = coupe.body.pass.id as string;
    const mismatch = await request(ctx.app)
      .post(`${baseA()}/visits`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({
        clientId,
        passId: coupePassId,
        serviceId: serviceA2Id,
        visitedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
        idempotencyKey: "pass-visit-mismatch-0001",
      });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe("PASS_SERVICE_MISMATCH");
    expect(await getPass(baseA(), clientId, coupePassId, tokenManagerA)).toMatchObject({
      remainingSessions: 10,
    });

    // Visite avec un forfait d'une autre cliente (même salon) : refusée et rien n'est décompté
    const other = await createClient(baseA(), tokenManagerA, "Chantal");
    const otherPass = await purchase(baseA(), other.clientId, tokenManagerA, {
      planId: planUnlimitedId,
    });
    const stolen = await request(ctx.app)
      .post(`${baseA()}/visits`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({
        clientId,
        passId: otherPass.body.pass.id as string,
        visitedAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
        idempotencyKey: "pass-visit-stolen-0001",
      });
    expect(stolen.status).toBe(404);
    expect(stolen.body.error.code).toBe("PASS_NOT_FOUND");
    expect(await getPass(baseA(), other.clientId, otherPass.body.pass.id as string, tokenManagerA)).toMatchObject({
      remainingSessions: 5,
    });

    // La visite avec prestation compatible consomme bien le forfait lié
    const coupeVisit = await request(ctx.app)
      .post(`${baseA()}/visits`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({
        clientId,
        passId: coupePassId,
        serviceId: serviceAId,
        visitedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        idempotencyKey: "pass-visit-coupe-0001",
      });
    expect(coupeVisit.status).toBe(201);
    expect(coupeVisit.body.pass.remainingSessions).toBe(9);
  });

  it("décompte manuel : épuisement, refus de trop consommer, geste commercial motivé et rechargement", async () => {
    const { clientId } = await createClient(baseA(), tokenManagerA, "Doris");
    const bought = await purchase(baseA(), clientId, tokenManagerA, { planId: planDuoId });
    expect(bought.status).toBe(201);
    const passId = bought.body.pass.id as string;

    const consume = (sessions: number, token = tokenEmployeeA) =>
      request(ctx.app)
        .post(`${baseA()}/clients/${clientId}/passes/${passId}/consume`)
        .set("Authorization", `Bearer ${token}`)
        .send({ sessions, reason: "Séance réalisée au salon" });

    const tooMany = await consume(5);
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.code).toBe("PASS_INSUFFICIENT_SESSIONS");

    const first = await consume(1);
    expect(first.status).toBe(200);
    expect(first.body.pass.remainingSessions).toBe(1);
    expect(first.body.pass.status).toBe("ACTIVE");
    expect(first.body.transaction.type).toBe("CONSUME");
    expect(first.body.transaction.sessionsDelta).toBe(-1);

    const second = await consume(1);
    expect(second.status).toBe(200);
    expect(second.body.pass.remainingSessions).toBe(0);
    expect(second.body.pass.status).toBe("EXHAUSTED");

    const exhausted = await consume(1);
    expect(exhausted.status).toBe(409);
    expect(exhausted.body.error.code).toBe("PASS_EXHAUSTED");

    const giftByEmployee = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/gift`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ sessions: 1, reason: "Geste commercial" });
    expect(giftByEmployee.status).toBe(403);
    expect(giftByEmployee.body.error.code).toBe("INSUFFICIENT_ROLE");

    const giftWithoutReason = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/gift`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ sessions: 1 });
    expect(giftWithoutReason.status).toBe(400);
    expect(giftWithoutReason.body.error.code).toBe("VALIDATION_ERROR");

    const gift = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/gift`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ sessions: 1, reason: "Retard de 20 minutes" });
    expect(gift.status).toBe(200);
    expect(gift.body.pass.remainingSessions).toBe(1);
    expect(gift.body.pass.totalSessions).toBe(3);
    expect(gift.body.pass.status).toBe("ACTIVE");
    expect(gift.body.transaction.type).toBe("GIFT");
    expect(gift.body.transaction.sessionsDelta).toBe(1);
    expect(gift.body.transaction.reason).toBe("Retard de 20 minutes");

    const third = await consume(1);
    expect(third.status).toBe(200);
    expect(third.body.pass.status).toBe("EXHAUSTED");

    const detail = await request(ctx.app)
      .get(`${baseA()}/clients/${clientId}/passes/${passId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    const types = (detail.body.transactions as Row[]).map((t) => t.type);
    expect(types).toEqual(["CONSUME", "GIFT", "CONSUME", "CONSUME", "PURCHASE"]);
    expect((detail.body.transactions as Row[]).find((t) => t.type === "GIFT")?.reason).toBe(
      "Retard de 20 minutes"
    );
  });

  it("prolongation : forfait expiré, refus des dates invalides, réactivation et expiration automatique", async () => {
    const { clientId } = await createClient(baseA(), tokenManagerA, "Estelle");
    const past = new Date(Date.now() - 40 * DAY_MS);
    const pastEnd = new Date(Date.now() - 10 * DAY_MS);
    const bought = await purchase(baseA(), clientId, tokenManagerA, {
      planId: planUnlimitedId,
      purchasedAt: past.toISOString(),
      expiresAt: pastEnd.toISOString(),
    });
    expect(bought.status).toBe(201);
    expect(bought.body.pass.status).toBe("EXPIRED");
    const passId = bought.body.pass.id as string;

    const consumeExpired = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/consume`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ sessions: 1 });
    expect(consumeExpired.status).toBe(409);
    expect(consumeExpired.body.error.code).toBe("PASS_EXPIRED");

    const extendByEmployee = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/extend`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ additionalDays: 30 });
    expect(extendByEmployee.status).toBe(403);

    const missingBoth = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/extend`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ reason: "Sans date" });
    expect(missingBoth.status).toBe(400);

    const invalidDate = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/extend`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ expiresAt: new Date(Date.now() - DAY_MS).toISOString() });
    expect(invalidDate.status).toBe(400);
    expect(invalidDate.body.error.code).toBe("INVALID_EXTENSION");

    const extended = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/extend`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ additionalDays: 30, reason: "Commerçant généreux" });
    expect(extended.status).toBe(200);
    expect(extended.body.pass.status).toBe("ACTIVE");
    expect(new Date(extended.body.pass.expiresAt).getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);
    expect(extended.body.transaction.type).toBe("EXTEND");
    expect(extended.body.transaction.sessionsDelta).toBe(0);

    const consumeAfterExtend = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/consume`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ sessions: 1 });
    expect(consumeAfterExtend.status).toBe(200);
    expect(consumeAfterExtend.body.pass.remainingSessions).toBe(4);

    // Expiration automatique : la date de fin passe dans le passé
    await ctx.pool.query(
      "UPDATE client_passes SET expires_at = now() - interval '1 hour' WHERE id = $1",
      [passId]
    );
    const list = await request(ctx.app)
      .get(`${baseA()}/clients/${clientId}/passes`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(list.status).toBe(200);
    expect(list.body.data[0].status).toBe("EXPIRED");

    const consumeAutoExpired = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/consume`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ sessions: 1 });
    expect(consumeAutoExpired.status).toBe(409);
    expect(consumeAutoExpired.body.error.code).toBe("PASS_EXPIRED");

    // Prolonger un forfait épuisé le laisse EXHAUSTED tant qu'aucune séance n'est ajoutée
    const bought2 = await purchase(baseA(), clientId, tokenManagerA, { planId: planDuoId });
    const pass2Id = bought2.body.pass.id as string;
    await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${pass2Id}/consume`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ sessions: 2 });
    const extendExhausted = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${pass2Id}/extend`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ additionalDays: 15 });
    expect(extendExhausted.status).toBe(200);
    expect(extendExhausted.body.pass.status).toBe("EXHAUSTED");
  });

  it("annulation : gérant uniquement, motif obligatoire, mouvements et solde figés", async () => {
    const { clientId } = await createClient(baseA(), tokenManagerA, "Fabiola");
    const bought = await purchase(baseA(), clientId, tokenManagerA, { planId: planUnlimitedId });
    const passId = bought.body.pass.id as string;

    const byEmployee = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/cancel`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ reason: "Remboursement demandé" });
    expect(byEmployee.status).toBe(403);

    const noReason = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/cancel`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({});
    expect(noReason.status).toBe(400);

    const cancelled = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/cancel`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ reason: "Remboursement demandé" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.pass.status).toBe("CANCELLED");
    expect(cancelled.body.pass.remainingSessions).toBe(0);
    expect(cancelled.body.pass.cancelReason).toBe("Remboursement demandé");
    expect(cancelled.body.transaction.type).toBe("CANCEL");
    expect(cancelled.body.transaction.sessionsDelta).toBe(-5);

    const again = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/cancel`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ reason: "Deuxième annulation" });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("PASS_ALREADY_CANCELLED");

    const consume = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/consume`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ sessions: 1 });
    expect(consume.status).toBe(409);
    expect(consume.body.error.code).toBe("PASS_CANCELLED");

    const gift = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/gift`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ sessions: 1, reason: "Geste impossible" });
    expect(gift.status).toBe(409);
    expect(gift.body.error.code).toBe("PASS_CANCELLED");

    const extend = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${passId}/extend`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ additionalDays: 10 });
    expect(extend.status).toBe(409);
    expect(extend.body.error.code).toBe("PASS_CANCELLED");

    const filtered = await request(ctx.app)
      .get(`${baseA()}/clients/${clientId}/passes?status=CANCELLED`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);

    const audit = await ctx.pool.query(
      "SELECT count(*)::int AS count FROM audit_logs WHERE salon_id = $1 AND entity_id = $2 AND action = 'PASS_CANCELLED'",
      [salonAId, passId]
    );
    expect(audit.rows[0].count).toBe(1);
  });

  it("isolation multi-salons : un gérant ne voit ni ne manipule les forfaits d'un autre salon", async () => {
    const { clientId: clientAId } = await createClient(baseA(), tokenManagerA, "Georgette");
    const { clientId: clientBId } = await createClient(baseB(), tokenManagerB, "Huguette");
    const passA = await purchase(baseA(), clientAId, tokenManagerA, { planId: planUnlimitedId });
    const passAId = passA.body.pass.id as string;
    const passB = await purchase(baseB(), clientBId, tokenManagerB, { planId: planBId });
    expect(passB.status).toBe(201);
    const passBId = passB.body.pass.id as string;

    const listPlansCross = await request(ctx.app)
      .get(`${baseA()}/pass-plans`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(listPlansCross.status).toBe(403);
    expect(listPlansCross.body.error.code).toBe("TENANT_ACCESS_DENIED");

    const listPassesCross = await request(ctx.app)
      .get(`${baseA()}/passes`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(listPassesCross.status).toBe(403);

    const remindersCross = await request(ctx.app)
      .get(`${baseA()}/passes/a-relancer`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(remindersCross.status).toBe(403);

    const clientPassesCross = await request(ctx.app)
      .get(`${baseA()}/clients/${clientAId}/passes`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(clientPassesCross.status).toBe(403);

    const buyForForeignClient = await purchase(baseB(), clientAId, tokenManagerB, {
      planId: planBId,
    });
    expect(buyForForeignClient.status).toBe(404);
    expect(buyForForeignClient.body.error.code).toBe("CLIENT_NOT_FOUND");

    const buyForeignPlan = await purchase(baseA(), clientAId, tokenManagerA, {
      planId: planBId,
    });
    expect(buyForeignPlan.status).toBe(404);
    expect(buyForeignPlan.body.error.code).toBe("PASS_PLAN_NOT_FOUND");

    // Passer par le bon salon mais avec l'identifiant de forfait d'un autre client / salon
    const consumeForeign = await request(ctx.app)
      .post(`${baseA()}/clients/${clientAId}/passes/${passBId}/consume`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ sessions: 1 });
    expect(consumeForeign.status).toBe(404);
    expect(consumeForeign.body.error.code).toBe("PASS_NOT_FOUND");

    const consumeForeignViaB = await request(ctx.app)
      .post(`${baseB()}/clients/${clientBId}/passes/${passAId}/consume`)
      .set("Authorization", `Bearer ${tokenManagerB}`)
      .send({ sessions: 1 });
    expect(consumeForeignViaB.status).toBe(404);

    const giftForeignViaA = await request(ctx.app)
      .post(`${baseA()}/clients/${clientAId}/passes/${passBId}/gift`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ sessions: 1, reason: "Tentative" });
    expect(giftForeignViaA.status).toBe(404);

    // Le forfait du salon B n'a pas été débité par ces tentatives
    const passBAfter = await getPass(baseB(), clientBId, passBId, tokenManagerB);
    expect(passBAfter.remainingSessions).toBe(3);
  });

  it("carte publique : expose les forfaits actifs et masque les forfaits annulés", async () => {
    const { clientId, cards } = await createClient(baseA(), tokenManagerA, "Irène");
    expect(cards.length).toBeGreaterThan(0);
    const publicToken = cards[0]!.publicToken;

    const kept = await purchase(baseA(), clientId, tokenManagerA, { planId: planUnlimitedId });
    const keptId = kept.body.pass.id as string;
    await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${keptId}/consume`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ sessions: 1 });

    const cancelled = await purchase(baseA(), clientId, tokenManagerA, { planId: planDuoId });
    const cancelledId = cancelled.body.pass.id as string;
    const cancelRes = await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${cancelledId}/cancel`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ reason: "Forfait offert par erreur" });
    expect(cancelRes.status).toBe(200);

    const cardRes = await request(ctx.app).get(`/api/v1/cards/${publicToken}`);
    expect(cardRes.status).toBe(200);
    const passes = cardRes.body.passes as Row[];
    expect(passes).toHaveLength(1);
    expect(passes[0]).toMatchObject({
      id: keptId,
      planName: "Carte 5 séances",
      sessionLabel: "séance",
      totalSessions: 5,
      remainingSessions: 4,
      status: "ACTIVE",
    });
    expect(typeof passes[0]?.expiresAt).toBe("string");
    // La réponse publique ne divulgue ni le hash du jeton ni les données internes du forfait
    expect(JSON.stringify(cardRes.body)).not.toContain("publicTokenHash");
    expect(JSON.stringify(passes)).not.toContain("clientId");
  });

  it("relances : liste des forfaits à relancer et job cron WhatsApp idempotent", async () => {
    const { clientId } = await createClient(baseA(), tokenManagerA, "Josiane");
    const low = await purchase(baseA(), clientId, tokenManagerA, { planId: planDuoId });
    const lowId = low.body.pass.id as string;
    await request(ctx.app)
      .post(`${baseA()}/clients/${clientId}/passes/${lowId}/consume`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ sessions: 1 });

    const soon = await purchase(baseA(), clientId, tokenManagerA, {
      planId: planUnlimitedId,
      expiresAt: new Date(Date.now() + 3 * DAY_MS).toISOString(),
    });
    const soonId = soon.body.pass.id as string;

    const list = await request(ctx.app)
      .get(`${baseA()}/passes/a-relancer?days=7&lowThreshold=1`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(list.status).toBe(200);
    const rows = list.body.data as Row[];
    const lowRow = rows.find((r) => r.id === lowId);
    const soonRow = rows.find((r) => r.id === soonId);
    expect(lowRow).toBeDefined();
    expect(soonRow).toBeDefined();
    expect(lowRow?.reminderReasons).toEqual(["LOW_BALANCE"]);
    expect(soonRow?.reminderReasons).toEqual(["EXPIRING_SOON"]);
    expect((lowRow?.client as Row).firstName).toBe("Josiane");

    const unauthorized = await request(ctx.app).post("/internal/cron/relances-forfaits");
    expect(unauthorized.status).toBe(401);

    const firstRun = await request(ctx.app)
      .post("/internal/cron/relances-forfaits")
      .set("x-cron-secret", ctx.env.CRON_SECRET);
    expect(firstRun.status).toBe(200);
    expect(firstRun.body.job).toBe("relances-forfaits");
    expect(firstRun.body.queued).toBeGreaterThanOrEqual(2);

    const secondRun = await request(ctx.app)
      .post("/internal/cron/relances-forfaits")
      .set("x-cron-secret", ctx.env.CRON_SECRET);
    expect(secondRun.status).toBe(200);
    expect(secondRun.body.queued).toBe(0);

    const outbox = await ctx.pool.query(
      "SELECT template_code, category, body_text, status, dedupe_key FROM outbox_messages WHERE salon_id = $1 AND client_id = $2 AND template_code = 'PASS_REMINDER' ORDER BY dedupe_key",
      [salonAId, clientId]
    );
    expect(outbox.rows).toHaveLength(2);
    for (const row of outbox.rows) {
      expect(row.category).toBe("SERVICE");
      expect(row.status).toBe("PENDING");
      expect(row.body_text).toContain("Josiane");
      expect(row.body_text).toContain("forfait");
    }
  });
});
