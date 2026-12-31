import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { SEED_EMAILS, startTestBackend, type TestBackend } from "./helpers/test-env";

interface Row {
  [key: string]: unknown;
}

/**
 * Rendez-vous : création, filtres (date / employé), prévention des chevauchements,
 * mise à jour de statut, créneaux disponibles et isolation multi-salons.
 *
 * Chaque scénario utilise sa propre journée de référence afin de rester indépendant
 * des rendez-vous créés par les autres tests (la base est partagée au sein du fichier).
 */
describe("Rendez-vous : création, chevauchements, statuts, créneaux et isolation", () => {
  let ctx: TestBackend;
  let salonAId: string;
  let salonBId: string;
  let tokenManagerA: string;
  let tokenEmployeeA: string;
  let tokenManagerB: string;
  let serviceAId: string;
  let clientAId: string;
  let clientBId: string;
  let membershipAId: string;
  let membershipBId: string;
  let phoneSeq = 0;

  const baseA = (): string => `/api/v1/salons/${salonAId}`;
  const baseB = (): string => `/api/v1/salons/${salonBId}`;

  const nextPhone = (): string => {
    phoneSeq += 1;
    return `066${String(800000 + phoneSeq)}`;
  };

  // Journée de référence par scénario (future, déterministe, sans ambiguïté).
  const DAY_CREATE = "2027-01-15";
  const DAY_LIST = "2027-01-16";
  const DAY_OVERLAP = "2027-01-17";
  const DAY_STATUS = "2027-01-18";
  const DAY_SLOTS = "2027-01-19";
  const DAY_ISOLATION = "2027-01-20";

  /** Construit un datetime ISO avec offset Africa/Libreville (UTC+1). */
  const onDay = (day: string, hhmm: string): string => `${day}T${hhmm}:00+01:00`;

  const createAppointment = async (
    base: string,
    token: string,
    body: Record<string, unknown>
  ) => {
    return request(ctx.app)
      .post(`${base}/appointments`)
      .set("Authorization", `Bearer ${token}`)
      .send(body);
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

    // Première prestation du salon A
    const servicesA = await request(ctx.app)
      .get(`${baseA()}/catalog/services`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(servicesA.status).toBe(200);
    serviceAId = servicesA.body.data[0].id as string;

    // Cliente du salon A
    const clientA = await request(ctx.app)
      .post(`${baseA()}/clients`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ firstName: "ClientRdv", phone: nextPhone() });
    expect(clientA.status).toBe(201);
    clientAId = clientA.body.client.id as string;

    // Cliente du salon B
    const clientB = await request(ctx.app)
      .post(`${baseB()}/clients`)
      .set("Authorization", `Bearer ${tokenManagerB}`)
      .send({ firstName: "ClientRdvB", phone: nextPhone() });
    expect(clientB.status).toBe(201);
    clientBId = clientB.body.client.id as string;

    // Adhésion d'un employé du salon A (pour l'affectation)
    const memA = await request(ctx.app)
      .get(`${baseA()}/memberships`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(memA.status).toBe(200);
    membershipAId = (
      (memA.body.data as Row[]).find((m) => m.role === "EMPLOYEE") ?? memA.body.data[0]
    ).id as string;

    // Adhésion d'un employé du salon B
    const memB = await request(ctx.app)
      .get(`${baseB()}/memberships`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(memB.status).toBe(200);
    membershipBId = (
      (memB.body.data as Row[]).find((m) => m.role === "EMPLOYEE") ?? memB.body.data[0]
    ).id as string;
  }, 180_000);

  afterAll(async () => {
    if (ctx) await ctx.close();
  }, 60_000);

  it("création : avec employé et prestation, sans affectation, et validation Zod", async () => {
    // Création complète (employé + prestation) par le gérant
    const full = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      serviceId: serviceAId,
      startsAt: onDay(DAY_CREATE, "09:00"),
      endsAt: onDay(DAY_CREATE, "09:30"),
      notes: "Première visite",
    });
    expect(full.status).toBe(201);
    expect(full.body.appointment.status).toBe("BOOKED");
    expect(full.body.appointment.assignedMembershipId).toBe(membershipAId);
    expect(full.body.appointment.serviceId).toBe(serviceAId);
    expect(full.body.appointment.notes).toBe("Première visite");

    // Création par une employée (scope salon, sans restriction de rôle)
    const byEmployee = await createAppointment(baseA(), tokenEmployeeA, {
      clientId: clientAId,
      startsAt: onDay(DAY_CREATE, "11:00"),
    });
    expect(byEmployee.status).toBe(201);
    expect(byEmployee.body.appointment.assignedMembershipId).toBeNull();

    // Validation Zod : date de début requise
    const missingStart = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      endsAt: onDay(DAY_CREATE, "10:00"),
    });
    expect(missingStart.status).toBe(400);
    expect(missingStart.body.error.code).toBe("VALIDATION_ERROR");

    // Date sans offset horaire -> refusée
    const badOffset = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      startsAt: `${DAY_CREATE}T09:00:00`,
    });
    expect(badOffset.status).toBe(400);

    // Client inexistant dans le salon
    const unknownClient = await createAppointment(baseA(), tokenManagerA, {
      clientId: "11111111-1111-4111-8111-111111111111",
      startsAt: onDay(DAY_CREATE, "14:00"),
    });
    expect(unknownClient.status).toBe(404);
    expect(unknownClient.body.error.code).toBe("CLIENT_NOT_FOUND");

    // Prestation d'un autre salon
    const foreignService = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      serviceId: "11111111-1111-4111-8111-111111111111",
      startsAt: onDay(DAY_CREATE, "15:00"),
    });
    expect(foreignService.status).toBe(404);
    expect(foreignService.body.error.code).toBe("SERVICE_NOT_FOUND");

    // Employé d'un autre salon
    const foreignMember = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipBId,
      startsAt: onDay(DAY_CREATE, "16:00"),
    });
    expect(foreignMember.status).toBe(404);
    expect(foreignMember.body.error.code).toBe("MEMBER_NOT_FOUND");
  });

  it("liste : filtres par date et par employé, tri chronologique, pagination et isolation", async () => {
    // Deux rendez-vous le jour de référence pour l'employé A
    await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      startsAt: onDay(DAY_LIST, "14:00"),
      endsAt: onDay(DAY_LIST, "14:30"),
    });
    await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      startsAt: onDay(DAY_LIST, "10:00"),
      endsAt: onDay(DAY_LIST, "10:30"),
    });
    // Un rendez-vous un autre jour
    await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      startsAt: onDay("2027-02-20", "10:00"),
    });

    const refDay = await request(ctx.app)
      .get(`${baseA()}/appointments?date=${DAY_LIST}`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(refDay.status).toBe(200);
    const refDayData = refDay.body.data as Row[];
    expect(refDayData).toHaveLength(2);
    // Tri chronologique croissant
    const starts = refDayData.map((a) => new Date(String(a.startsAt)).getTime());
    expect(starts).toEqual([...starts].sort((x, y) => x - y));
    // Le plus tôt est à 10:00 locales = 09:00 UTC
    const firstStart = refDayData[0]?.startsAt;
    expect(firstStart).toBeDefined();
    expect(new Date(String(firstStart)).getUTCHours()).toBe(9);

    const byMember = await request(ctx.app)
      .get(`${baseA()}/appointments?date=${DAY_LIST}&assignedMembershipId=${membershipAId}`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(byMember.status).toBe(200);
    expect(byMember.body.data).toHaveLength(2);
    for (const row of byMember.body.data as Row[]) {
      expect(row.assignedMembershipId).toBe(membershipAId);
    }

    // Le rendez-vous d'un autre jour n'apparaît pas pour la journée de référence
    const otherDay = await request(ctx.app)
      .get(`${baseA()}/appointments?date=2027-02-20`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(otherDay.status).toBe(200);
    expect(otherDay.body.data).toHaveLength(1);

    // Pagination
    const paginated = await request(ctx.app)
      .get(`${baseA()}/appointments?date=${DAY_LIST}&page=1&limit=1`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`);
    expect(paginated.status).toBe(200);
    expect(paginated.body.data).toHaveLength(1);
    expect(paginated.body.pagination.total).toBe(2);
    expect(paginated.body.pagination.page).toBe(1);

    // Isolation : le gérant B ne voit pas les rendez-vous du salon A
    const cross = await request(ctx.app)
      .get(`${baseA()}/appointments?date=${DAY_LIST}`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(cross.status).toBe(403);
    expect(cross.body.error.code).toBe("TENANT_ACCESS_DENIED");
  });

  it("prévention des chevauchements : même employé refusé, sans employé autorisé", async () => {
    // Premier rendez-vous de l'employé A à 12:00-12:30
    const first = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      startsAt: onDay(DAY_OVERLAP, "12:00"),
      endsAt: onDay(DAY_OVERLAP, "12:30"),
    });
    expect(first.status).toBe(201);

    // Chevauchement partiel avec le même employé -> refusé
    const overlap = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      startsAt: onDay(DAY_OVERLAP, "12:15"),
      endsAt: onDay(DAY_OVERLAP, "12:45"),
    });
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe("APPOINTMENT_OVERLAP");

    // Imbrication complète -> refusée aussi
    const nested = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      startsAt: onDay(DAY_OVERLAP, "12:05"),
      endsAt: onDay(DAY_OVERLAP, "12:25"),
    });
    expect(nested.status).toBe(409);
    expect(nested.body.error.code).toBe("APPOINTMENT_OVERLAP");

    // Créneau consécutif (commence à la fin du premier) -> autorisé
    const consecutive = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      startsAt: onDay(DAY_OVERLAP, "12:30"),
      endsAt: onDay(DAY_OVERLAP, "13:00"),
    });
    expect(consecutive.status).toBe(201);

    // Rendez-vous sans employé : pas de contrôle de chevauchement (deux autorisés)
    const noMember1 = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      startsAt: onDay(DAY_OVERLAP, "12:00"),
      endsAt: onDay(DAY_OVERLAP, "12:30"),
    });
    expect(noMember1.status).toBe(201);
    const noMember2 = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      startsAt: onDay(DAY_OVERLAP, "12:10"),
      endsAt: onDay(DAY_OVERLAP, "12:40"),
    });
    expect(noMember2.status).toBe(201);
  });

  it("statuts : confirmation, honoré, statut invalide, inexistant et audit", async () => {
    const created = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      startsAt: onDay(DAY_STATUS, "17:00"),
      endsAt: onDay(DAY_STATUS, "17:30"),
    });
    expect(created.status).toBe(201);
    const appointmentId = created.body.appointment.id as string;

    const confirm = await request(ctx.app)
      .patch(`${baseA()}/appointments/${appointmentId}/status`)
      .set("Authorization", `Bearer ${tokenEmployeeA}`)
      .send({ status: "CONFIRMED" });
    expect(confirm.status).toBe(200);
    expect(confirm.body.appointment.status).toBe("CONFIRMED");

    const done = await request(ctx.app)
      .patch(`${baseA()}/appointments/${appointmentId}/status`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ status: "DONE" });
    expect(done.status).toBe(200);
    expect(done.body.appointment.status).toBe("DONE");

    // Statut invalide -> validation Zod
    const invalid = await request(ctx.app)
      .patch(`${baseA()}/appointments/${appointmentId}/status`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ status: "INVALID_STATUS" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");

    // Rendez-vous inexistant dans le salon
    const unknown = await request(ctx.app)
      .patch(`${baseA()}/appointments/11111111-1111-4111-8111-111111111111/status`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ status: "CANCELLED" });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("APPOINTMENT_NOT_FOUND");

    // Audit tracé pour les mises à jour de statut
    const audit = await ctx.pool.query(
      "SELECT count(*)::int AS count FROM audit_logs WHERE salon_id = $1 AND entity_id = $2 AND action = 'APPOINTMENT_STATUS_UPDATED'",
      [salonAId, appointmentId]
    );
    expect(audit.rows[0].count).toBeGreaterThanOrEqual(2);
  });

  it("créneaux disponibles : reflète les rendez-vous existants, filtre employé et validation", async () => {
    // Un rendez-vous à 10:00-10:30 pour l'employé A (journée dédiée à ce test)
    const booked = await createAppointment(baseA(), tokenManagerA, {
      clientId: clientAId,
      assignedMembershipId: membershipAId,
      startsAt: onDay(DAY_SLOTS, "10:00"),
      endsAt: onDay(DAY_SLOTS, "10:30"),
    });
    expect(booked.status).toBe(201);

    const slots = await request(ctx.app)
      .get(
        `${baseA()}/appointments/available-slots?date=${DAY_SLOTS}&assignedMembershipId=${membershipAId}&slotMinutes=30&openTime=09:00&closeTime=11:00`
      )
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(slots.status).toBe(200);
    expect(slots.body.date).toBe(DAY_SLOTS);
    const slotList = slots.body.slots as Array<{ start: string; end: string; available: boolean }>;
    // 09:00-09:30 libre, 09:30-10:00 libre, 10:00-10:30 OCCUPÉ, 10:30-11:00 libre
    expect(slotList).toHaveLength(4);
    const busySlots = slotList.filter((s) => !s.available);
    expect(busySlots).toHaveLength(1);
    // Le créneau occupé démarre à 10:00 locales = 09:00 UTC
    expect(new Date(busySlots[0]!.start).getUTCHours()).toBe(9);
    expect(new Date(busySlots[0]!.start).getUTCMinutes()).toBe(0);

    // Sans filtre employé, le créneau 10:00-10:30 est aussi occupé
    const slotsAll = await request(ctx.app)
      .get(
        `${baseA()}/appointments/available-slots?date=${DAY_SLOTS}&slotMinutes=30&openTime=10:00&closeTime=10:30`
      )
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(slotsAll.status).toBe(200);
    expect(slotsAll.body.slots).toHaveLength(1);
    expect(slotsAll.body.slots[0].available).toBe(false);

    // Date invalide -> validation Zod
    const badDate = await request(ctx.app)
      .get(`${baseA()}/appointments/available-slots?date=15-01-2027`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(badDate.status).toBe(400);
    expect(badDate.body.error.code).toBe("VALIDATION_ERROR");

    // Isolation : le gérant B n'accède pas aux créneaux du salon A
    const cross = await request(ctx.app)
      .get(`${baseA()}/appointments/available-slots?date=${DAY_SLOTS}`)
      .set("Authorization", `Bearer ${tokenManagerB}`);
    expect(cross.status).toBe(403);
  });

  it("isolation multi-salons : un salon ne crée ni ne modifie les rendez-vous d'un autre", async () => {
    // Un rendez-vous dans le salon B
    const inB = await createAppointment(baseB(), tokenManagerB, {
      clientId: clientBId,
      assignedMembershipId: membershipBId,
      startsAt: onDay(DAY_ISOLATION, "10:00"),
      endsAt: onDay(DAY_ISOLATION, "10:30"),
    });
    expect(inB.status).toBe(201);
    const appointmentBId = inB.body.appointment.id as string;

    // Le salon A ne peut pas lister les rendez-vous via l'URL du salon B
    const listCross = await request(ctx.app)
      .get(`${baseB()}/appointments`)
      .set("Authorization", `Bearer ${tokenManagerA}`);
    expect(listCross.status).toBe(403);

    // Le salon A ne peut pas modifier le statut d'un rendez-vous du salon B
    const statusCross = await request(ctx.app)
      .patch(`${baseB()}/appointments/${appointmentBId}/status`)
      .set("Authorization", `Bearer ${tokenManagerA}`)
      .send({ status: "CANCELLED" });
    expect(statusCross.status).toBe(403);

    // Le salon B ne peut pas créer un rendez-vous pour une cliente du salon A
    const crossClient = await createAppointment(baseB(), tokenManagerB, {
      clientId: clientAId,
      startsAt: onDay(DAY_ISOLATION, "11:00"),
    });
    expect(crossClient.status).toBe(404);
    expect(crossClient.body.error.code).toBe("CLIENT_NOT_FOUND");
  });
});
