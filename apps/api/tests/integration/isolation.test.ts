import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { sql } from "drizzle-orm";
import { SEED_EMAILS, startTestBackend, type TestBackend } from "./helpers/test-env";

describe("Isolation multi-salons et contrôle des rôles (RBAC)", () => {
  let ctx: TestBackend;
  let salonAId: string;
  let salonBId: string;
  let tokenManagerA: string;
  let tokenEmployeeA: string;
  let tokenManagerB: string;
  let tokenSuperAdmin: string;
  let clientBId: string;
  let membershipBId: string;

  beforeAll(async () => {
    ctx = await startTestBackend();

    const sAdmin = await ctx.login(SEED_EMAILS.superAdmin, "AdminSeedPass2026!");
    tokenSuperAdmin = sAdmin.accessToken;

    const sMA = await ctx.login(SEED_EMAILS.managerA);
    tokenManagerA = sMA.accessToken;

    const sEA = await ctx.login(SEED_EMAILS.employeeA);
    tokenEmployeeA = sEA.accessToken;

    const sMB = await ctx.login(SEED_EMAILS.managerB);
    tokenManagerB = sMB.accessToken;

    salonAId = sMA.user.memberships[0]!.salonId;
    salonBId = sMB.user.memberships[0]!.salonId;

    const clientsB = await request(ctx.app)
      .get(`/api/v1/salons/${salonBId}/clients`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(clientsB.status).toBe(200);
    clientBId = clientsB.body.data[0].id;

    const membersB = await request(ctx.app)
      .get(`/api/v1/salons/${salonBId}/memberships`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(membersB.status).toBe(200);
    membershipBId = membersB.body.data.find(
      (m: { role: string }) => m.role === "EMPLOYEE"
    ).id;
  }, 180_000);

  afterAll(async () => {
    if (ctx) await ctx.close();
  }, 60_000);

  it("le seed est idempotent et le même numéro peut exister dans deux salons distincts", async () => {
    const counts = await ctx.db.execute<{ count: string }>(sql`SELECT count(*)::text AS count FROM salons`);
    expect(Number((counts.rows[0] as { count: string }).count)).toBe(2);

    // Preuve directe depuis le seed : le numéro canonique +24166110001 existe à la fois dans A et B
    const countAcrossSalons = await ctx.db.execute<{ count: string }>(
      sql`SELECT count(DISTINCT salon_id)::text AS count FROM clients WHERE phone_e164 = '+24166110001'`
    );
    expect(Number((countAcrossSalons.rows[0] as { count: string }).count)).toBe(2);

    // Doublon refusé quand on tente de le ré-inscrire dans Salon B sous une autre écriture
    const inB = await request(ctx.app)
      .post(`/api/v1/salons/${salonBId}/clients`)
      .set("Authorization", `Bearer ${tokenManagerB}`)
      .send({ firstName: "DoublonMemeSalonB", phone: "066 11 00 01" });
    expect(inB.status).toBe(409);

    // Un même numéro peut être inscrit dans A et dans B sous deux écritures différentes
    const createInA = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/clients`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ firstName: "PartageA", phone: "066 99 88 77" });
    expect(createInA.status).toBe(201);

    const createSameInB = await request(ctx.app)
      .post(`/api/v1/salons/${salonBId}/clients`)
      .set("Authorization", `Bearer ${tokenManagerB}`)
      .send({ firstName: "PartageB", phone: "+241 66 99 88 77" });
    expect(createSameInB.status).toBe(201);
    expect(createSameInB.body.client.salonId).toBe(salonBId);
    expect(createSameInB.body.client.phoneE164).toBe(createInA.body.client.phoneE164);

    // Doublon DANS LE MÊME salon refusé (même saisi avec le 0 trunk après +241)
    const dupInA = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/clients`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ firstName: "DoublonMemeSalon", phone: "+241 066 99 88 77" });
    expect(dupInA.status).toBe(409);
    expect(dupInA.body.error.code).toBe("CLIENT_PHONE_EXISTS");
  });

  it("interdit au gérant A d'accéder au salon B par l'URL (GET, liste clients, dashboard)", async () => {
    const getSalonB = await request(ctx.app)
      .get(`/api/v1/salons/${salonBId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(getSalonB.status).toBe(403);
    expect(getSalonB.body.error.code).toBe("TENANT_ACCESS_DENIED");

    const listClientsB = await request(ctx.app)
      .get(`/api/v1/salons/${salonBId}/clients`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(listClientsB.status).toBe(403);

    const dashboardB = await request(ctx.app)
      .get(`/api/v1/salons/${salonBId}/dashboard/summary`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(dashboardB.status).toBe(403);

    const createClientInB = await request(ctx.app)
      .post(`/api/v1/salons/${salonBId}/clients`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ firstName: "Injection", phone: "0677889900" });
    expect(createClientInB.status).toBe(403);
  });

  it("empêche toute fuite d'identifiant : client de B demandé via salon A renvoie 404 (double filtre salon_id + id)", async () => {
    const crossRead = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/clients/${clientBId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(crossRead.status).toBe(404);
    expect(crossRead.body.error.code).toBe("CLIENT_NOT_FOUND");

    const crossExport = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/clients/${clientBId}/export`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(crossExport.status).toBe(404);
  });

  it("réserve l'export des données client au gérant (l'employé reçoit 403 INSUFFICIENT_ROLE) et trace l'audit", async () => {
    const listA = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/clients?limit=1`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(listA.status).toBe(200);
    const clientAId = listA.body.data[0].id as string;

    // L'employé peut lire la fiche client de son salon, mais PAS l'exporter
    const readByEmployee = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/clients/${clientAId}`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(readByEmployee.status).toBe(200);

    const exportByEmployee = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/clients/${clientAId}/export`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(exportByEmployee.status).toBe(403);
    expect(exportByEmployee.body.error.code).toBe("INSUFFICIENT_ROLE");

    // Le gérant du salon peut exporter, et l'opération est auditée
    const exportByManager = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/clients/${clientAId}/export`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(exportByManager.status).toBe(200);
    expect(exportByManager.body.client.id).toBe(clientAId);
    expect(Array.isArray(exportByManager.body.consents)).toBe(true);

    const auditRows = await ctx.db.execute<{ count: string }>(
      sql`SELECT count(*)::text AS count FROM audit_logs WHERE salon_id = ${salonAId} AND entity_id = ${clientAId} AND action = 'CLIENT_DATA_EXPORTED'`
    );
    expect(Number(auditRows.rows[0]?.count)).toBe(1);
  });

  it("empêche le gérant A de modifier une adhésion (membership) appartenant au salon B", async () => {
    // Via URL salon B : 403
    const viaB = await request(ctx.app)
      .patch(`/api/v1/salons/${salonBId}/memberships/${membershipBId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ status: "SUSPENDED" });
    expect(viaB.status).toBe(403);

    // Via URL salon A mais membershipId de B : 404 (jamais modifié !)
    const viaA = await request(ctx.app)
      .patch(`/api/v1/salons/${salonAId}/memberships/${membershipBId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ status: "SUSPENDED" });
    expect(viaA.status).toBe(404);

    // Vérifie en base que l'adhésion de B est toujours ACTIVE
    const stillActive = await ctx.db.execute<{ status: string }>(
      sql`SELECT status FROM memberships WHERE id = ${membershipBId}::uuid`
    );
    expect((stillActive.rows[0] as { status: string }).status).toBe("ACTIVE");
  });

  it("rejette tout salonId malveillant dans le corps (400) et force le salon_id du serveur", async () => {
    // Schéma strict : envoyer salonId dans le body est refusé en 400
    const withBodySalonId = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/clients`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ firstName: "Tentative", phone: "066 55 44 33", salonId: salonBId });
    expect(withBodySalonId.status).toBe(400);

    // Et même si le client n'envoie pas salonId, la création tombe TOUJOURS dans le salon A
    const created = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/clients`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ firstName: "ClientEmployeA", phone: "066 55 44 33" });
    expect(created.status).toBe(201);
    expect(created.body.client.salonId).toBe(salonAId);
  });

  it("applique les restrictions RBAC : employé ne gère pas l'équipe, n'exporte pas et ne modifie pas le salon", async () => {
    const listMembers = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/memberships`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(listMembers.status).toBe(403);
    expect(listMembers.body.error.code).toBe("INSUFFICIENT_ROLE");

    const createMember = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/memberships`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({
        fullName: "Pirate",
        email: "pirate@example.com",
        password: "Password123456",
      });
    expect(createMember.status).toBe(403);

    const patchSalon = await request(ctx.app)
      .patch(`/api/v1/salons/${salonAId}`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ name: "Nom piraté" });
    expect(patchSalon.status).toBe(403);

    // Liste clients OK pour l'employé de SON salon, et aucun client de B dans la liste
    const listOwnClients = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/clients?limit=100`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(listOwnClients.status).toBe(200);
    const ids = listOwnClients.body.data.map((c: { id: string }) => c.id);
    expect(ids).not.toContain(clientBId);
    for (const c of listOwnClients.body.data) {
      expect(c.salonId).toBe(salonAId);
    }
  });

  it("interdit au gérant A de suspendre son salon ou d'utiliser les routes super admin", async () => {
    const suspendSelf = await request(ctx.app)
      .patch(`/api/v1/salons/${salonAId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ status: "SUSPENDED" });
    expect(suspendSelf.status).toBe(403);

    const adminList = await request(ctx.app)
      .get("/api/v1/admin/salons")
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(adminList.status).toBe(403);
  });

  it("protège le dernier gérant actif contre la rétrogradation ou la suspension", async () => {
    const membersA = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/memberships`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    const selfMembership = membersA.body.data.find(
      (m: { email: string }) => m.email === SEED_EMAILS.managerA
    );

    const demote = await request(ctx.app)
      .patch(`/api/v1/salons/${salonAId}/memberships/${selfMembership.id}`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ role: "EMPLOYEE" });
    expect(demote.status).toBe(409);
    expect(demote.body.error.code).toBe("LAST_MANAGER_PROTECTED");
  });

  it("rejette un code de parrainage provenant d'un autre salon", async () => {
    const clientsB = await request(ctx.app)
      .get(`/api/v1/salons/${salonBId}/clients?limit=1`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    const codeB = clientsB.body.data[0].referralCode as string;

    const res = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/clients`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ firstName: "FilleulInterSalon", phone: "066 12 39 99", referralCodeUsed: codeB });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_REFERRAL_CODE");
  });

  it("permet au super admin de créer un salon, le suspendre et bloque alors ses membres", async () => {
    const createRes = await request(ctx.app)
      .post("/api/v1/admin/salons")
      .set("Authorization", `Bearer ${tokenSuperAdmin}`)
      .send({
        name: "Salon Suspendu Test",
        slug: "salon-suspendu-test",
        phone: "066777888",
        manager: {
          fullName: "Gérant Suspendu",
          email: "gerant.suspendu@example.com",
          password: "PasswordSuspendu123",
        },
        trialDays: 14,
      });
    expect(createRes.status).toBe(201);
    const newSalonId = createRes.body.salon.id as string;

    const managerSuspended = await ctx.login("gerant.suspendu@example.com", "PasswordSuspendu123");
    const okBefore = await request(ctx.app)
      .get(`/api/v1/salons/${newSalonId}/clients`)
      .set("Authorization", `Bearer ${managerSuspended.accessToken}`);
    expect(okBefore.status).toBe(200);

    const suspend = await request(ctx.app)
      .patch(`/api/v1/admin/salons/${newSalonId}`)
      .set("Authorization", `Bearer ${tokenSuperAdmin}`)
      .send({ status: "SUSPENDED" });
    expect(suspend.status).toBe(200);

    const blocked = await request(ctx.app)
      .get(`/api/v1/salons/${newSalonId}/clients`)
      .set("Authorization", `Bearer ${managerSuspended.accessToken}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("SALON_SUSPENDED");

    // Le super admin garde l'accès pour administrer
    const adminStillOk = await request(ctx.app)
      .get(`/api/v1/salons/${newSalonId}`)
      .set("Authorization", `Bearer ${tokenSuperAdmin}`);
    expect(adminStillOk.status).toBe(200);

    // Enregistrement d'un suivi d'abonnement (montant entier en FCFA)
    const subscription = await request(ctx.app)
      .put(`/api/v1/admin/salons/${newSalonId}/subscription`)
      .set("Authorization", `Bearer ${tokenSuperAdmin}`)
      .send({
        planCode: "STANDARD",
        status: "ACTIVE",
        periodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
        amountXaf: 15000,
        paymentMethodManual: "AIRTEL_MONEY",
      });
    expect(subscription.status).toBe(200);
    expect(subscription.body.subscription.amountXaf).toBe(15000);
    expect(subscription.body.subscription.status).toBe("ACTIVE");

    // Réactivation du salon : les membres retrouvent l'accès
    const reactivate = await request(ctx.app)
      .patch(`/api/v1/admin/salons/${newSalonId}`)
      .set("Authorization", `Bearer ${tokenSuperAdmin}`)
      .send({ status: "ACTIVE" });
    expect(reactivate.status).toBe(200);

    const okAfter = await request(ctx.app)
      .get(`/api/v1/salons/${newSalonId}/clients`)
      .set("Authorization", `Bearer ${managerSuspended.accessToken}`);
    expect(okAfter.status).toBe(200);
  });

  it("expose un résumé de tableau de bord réel et isolé par salon", async () => {
    const resA = await request(ctx.app)
      .get(`/api/v1/salons/${salonAId}/dashboard/summary`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    const resB = await request(ctx.app)
      .get(`/api/v1/salons/${salonBId}/dashboard/summary`)
      .set("Authorization", `Bearer ${tokenManagerB}`);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(resA.body.salonId).toBe(salonAId);
    expect(resB.body.salonId).toBe(salonBId);
    expect(resA.body.activeClients).toBeGreaterThan(0);
    expect(resB.body.activeClients).toBeGreaterThan(0);
    expect(resA.body.activeStaff).toBe(2);
  });

  it("anonymise un client (droit à l'effacement) en respectant RBAC et l'isolation des salons", async () => {
    // Création d'un client de test dans le salon A
    const created = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/clients`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({
        firstName: "A Effacer",
        lastName: "NomConfidentiel",
        phone: "066 77 88 99",
        consentMarketing: true,
      });
    expect(created.status).toBe(201);
    const clientId = created.body.client.id as string;

    // 1. Un employé n'a PAS le droit d'anonymiser (réservé au gérant)
    const byEmployee = await request(ctx.app)
      .delete(`/api/v1/salons/${salonAId}/clients/${clientId}`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(byEmployee.status).toBe(403);
    expect(byEmployee.body.error.code).toBe("INSUFFICIENT_ROLE");

    // 2. Le gérant B ne peut pas anonymiser en passant par son propre salon B (404, pas 403 qui révélerait l'existence)
    const crossSalon = await request(ctx.app)
      .delete(`/api/v1/salons/${salonBId}/clients/${clientId}`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(crossSalon.status).toBe(404);
    expect(crossSalon.body.error.code).toBe("CLIENT_NOT_FOUND");

    // 3. Le gérant B ne peut pas non plus passer par l'URL du salon A (403 TENANT_ACCESS_DENIED)
    const crossScope = await request(ctx.app)
      .delete(`/api/v1/salons/${salonAId}/clients/${clientId}`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(crossScope.status).toBe(403);

    // 4. Le gérant A anonymise légitimement le client de SON salon
    const ok = await request(ctx.app)
      .delete(`/api/v1/salons/${salonAId}/clients/${clientId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(ok.status).toBe(200);
    expect(ok.body.anonymized).toBe(true);
    expect(ok.body.client.status).toBe("ANONYMIZED");
    expect(ok.body.client.anonymizedAt).toBeTruthy();
    expect(ok.body.client.lastName).toBeNull();
    expect(ok.body.client.firstName).not.toContain("A Effacer");
    expect(ok.body.client.phoneE164).not.toBe(created.body.client.phoneE164);
    expect(ok.body.client.phoneE164.startsWith("+999")).toBe(true);

    // 5. Tous les consentements du client sont retirés
    const consentRows = await ctx.db.execute<{ service_opt_in: boolean; marketing_opt_in: boolean }>(
      sql`SELECT service_opt_in, marketing_opt_in FROM consents WHERE salon_id = ${salonAId} AND client_id = ${clientId}`
    );
    expect(consentRows.rows.length).toBeGreaterThan(0);
    for (const row of consentRows.rows) {
      expect(row.service_opt_in).toBe(false);
      expect(row.marketing_opt_in).toBe(false);
    }

    // 6. Le numéro réel libéré peut être réinscrit dans le même salon
    const reRegistered = await request(ctx.app)
      .post(`/api/v1/salons/${salonAId}/clients`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ firstName: "NouvellePersonne", phone: "+241 66 77 88 99" });
    expect(reRegistered.status).toBe(201);

    // 7. Seconde anonymisation refusée (conflit)
    const again = await request(ctx.app)
      .delete(`/api/v1/salons/${salonAId}/clients/${clientId}`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("CLIENT_ALREADY_ANONYMIZED");

    // 8. Trace d'audit sans donnée personnelle
    const auditRows = await ctx.db.execute<{ count: string }>(
      sql`SELECT count(*)::text AS count FROM audit_logs WHERE salon_id = ${salonAId} AND entity_id = ${clientId} AND action = 'CLIENT_ANONYMIZED'`
    );
    expect(Number(auditRows.rows[0]?.count)).toBe(1);
  });

  it("publie un document OpenAPI à jour et une page de documentation", async () => {
    const spec = await request(ctx.app).get("/openapi.json");
    expect(spec.status).toBe(200);
    expect(spec.body.openapi).toMatch(/^3\.1/);

    const expectedPaths: Record<string, string[]> = {
      "/health": ["get"],
      "/health/db": ["get"],
      "/api/v1/auth/setup-status": ["get"],
      "/api/v1/auth/setup": ["post"],
      "/api/v1/auth/login": ["post"],
      "/api/v1/auth/refresh": ["post"],
      "/api/v1/auth/logout": ["post"],
      "/api/v1/auth/logout-all": ["post"],
      "/api/v1/auth/me": ["get"],
      "/api/v1/auth/password/change": ["post"],
      "/api/v1/admin/salons": ["get", "post"],
      "/api/v1/admin/salons/{salonId}": ["get", "patch"],
      "/api/v1/admin/salons/{salonId}/subscription": ["put"],
      "/api/v1/salons/{salonId}": ["get", "patch"],
      "/api/v1/salons/{salonId}/dashboard/summary": ["get"],
      "/api/v1/salons/{salonId}/memberships": ["get", "post"],
      "/api/v1/salons/{salonId}/memberships/{membershipId}": ["patch"],
      "/api/v1/salons/{salonId}/clients": ["get", "post"],
      "/api/v1/salons/{salonId}/clients/{clientId}": ["get", "delete"],
      "/api/v1/salons/{salonId}/clients/{clientId}/export": ["get"],
      // Phase 2
      "/api/v1/salons/{salonId}/programs": ["get", "post"],
      "/api/v1/salons/{salonId}/programs/{programId}": ["patch"],
      "/api/v1/salons/{salonId}/catalog/services": ["get", "post"],
      "/api/v1/salons/{salonId}/catalog/services/{serviceId}": ["patch"],
      "/api/v1/salons/{salonId}/clients/{clientId}/cards": ["get", "post"],
      "/api/v1/salons/{salonId}/clients/{clientId}/cards/lookup": ["post"],
      "/api/v1/salons/{salonId}/clients/{clientId}/cards/{cardId}/rotate-token": ["post"],
      "/api/v1/salons/{salonId}/clients/{clientId}/cards/{cardId}/revoke": ["post"],
      "/api/v1/cards/{publicToken}": ["get", "patch"],
      "/api/v1/cards/{publicToken}/qr": ["get"],
      "/api/v1/salons/{salonId}/visits": ["get", "post"],
      "/api/v1/salons/{salonId}/visits/{visitId}/cancel": ["post"],
      // Forfaits prépayés (cartes d'abonnement)
      "/api/v1/salons/{salonId}/pass-plans": ["get", "post"],
      "/api/v1/salons/{salonId}/pass-plans/{planId}": ["patch"],
      "/api/v1/salons/{salonId}/passes": ["get"],
      "/api/v1/salons/{salonId}/passes/a-relancer": ["get"],
      "/api/v1/salons/{salonId}/clients/{clientId}/passes": ["get", "post"],
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}": ["get"],
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}/consume": ["post"],
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}/gift": ["post"],
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}/extend": ["post"],
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}/cancel": ["post"],
      // Phase 3
      "/api/v1/salons/{salonId}/redemptions": ["post"],
      "/api/v1/salons/{salonId}/redemptions/clients/{clientId}/rewards": ["get"],
      "/api/v1/salons/{salonId}/referrals": ["get"],
      "/api/v1/salons/{salonId}/referrals/clients/{clientId}/progress": ["get"],
      "/api/v1/salons/{salonId}/referrals/tiers": ["get", "post"],
      "/api/v1/salons/{salonId}/referrals/tiers/{tierId}": ["patch"],
      // Phase 5
      "/api/v1/salons/{salonId}/appointments": ["get", "post"],
      "/api/v1/salons/{salonId}/appointments/{appointmentId}/status": ["patch"],
      "/api/v1/salons/{salonId}/campaigns": ["get", "post"],
      "/api/v1/salons/{salonId}/campaigns/{campaignId}/confirm": ["post"],
      "/api/v1/salons/{salonId}/campaigns/{campaignId}/execute": ["post"],
      // Phase 6
      "/api/v1/admin/stats/global": ["get"],
      "/api/v1/admin/stats/bysalon": ["get"],
      // Phase 7
      "/api/v1/salons/{salonId}/relances/config": ["get", "patch"],
      "/api/v1/salons/{salonId}/relances/clients/{clientId}/preferences": ["get", "patch"],
      "/api/v1/salons/{salonId}/relances/a-relancer": ["get"],
      "/api/v1/salons/{salonId}/ia-confirmation/config": ["get", "patch"],
      "/api/v1/salons/{salonId}/ia-confirmation/confirmation/envoyer": ["post"],
      "/api/v1/salons/{salonId}/ia-confirmation/confirmation/repondre": ["post"],
      "/api/v1/salons/{salonId}/ia-confirmation/conversations": ["get"],
      // Phase 8
      "/api/v1/salons/{salonId}/subscription": ["get", "post", "patch"],
      "/api/v1/stats/admin/detailed": ["get"],
      "/api/v1/stats/admin/bysalon": ["get"],
      "/api/v1/stats/{salonId}": ["get"],
    };

    expect(Object.keys(spec.body.paths).sort()).toEqual(Object.keys(expectedPaths).sort());
    for (const [path, methods] of Object.entries(expectedPaths)) {
      for (const method of methods) {
        expect(spec.body.paths[path][method], `${method.toUpperCase()} ${path}`).toBeDefined();
      }
    }

    const docs = await request(ctx.app).get("/docs");
    expect(docs.status).toBe(200);
    expect(docs.text).toContain("openapi.json");
  });
});
