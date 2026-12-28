import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { AppDatabase } from "../../config/db";
import { shouldUseSsl } from "../../config/db";
import {
  clients,
  consents,
  loyaltyCards,
  loyaltyPrograms,
  memberships,
  messageTemplates,
  referrals,
  referralTiers,
  salons,
  services,
  subscriptions,
  users,
  waSessions,
} from "../schema";
import { hashPassword } from "../../services/password.service";
import { DEFAULT_REFERRAL_TIERS } from "../../modules/salons/salons.service";
import { runMigrations } from "../migrate";

export interface SeedOptions {
  superAdminEmail: string;
  superAdminPassword: string;
  staffPassword: string;
}

export interface SeedResult {
  salonIds: string[];
  superAdminId: string;
}

async function ensureUser(params: {
  db: AppDatabase;
  email: string;
  fullName: string;
  phoneE164: string | null;
  passwordHash: string;
  isSuperAdmin?: boolean;
}): Promise<string> {
  const { db, email, fullName, phoneE164, passwordHash, isSuperAdmin = false } = params;
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1);
  if (existing[0]) {
    return existing[0].id;
  }
  const inserted = await db
    .insert(users)
    .values({
      email: normalizedEmail,
      phoneE164,
      fullName,
      passwordHash,
      isSuperAdmin,
      status: "ACTIVE",
    })
    .returning({ id: users.id });
  const row = inserted[0];
  if (!row) throw new Error(`Échec création utilisateur seed ${normalizedEmail}`);
  return row.id;
}

async function ensureSalon(params: {
  db: AppDatabase;
  name: string;
  slug: string;
  phoneE164: string;
  address: string;
  managerUserId: string;
  employeeUserId: string;
}): Promise<string> {
  const { db, name, slug, phoneE164, address, managerUserId, employeeUserId } = params;
  const existing = await db.select({ id: salons.id }).from(salons).where(eq(salons.slug, slug)).limit(1);

  let salonId: string;
  if (existing[0]) {
    salonId = existing[0].id;
  } else {
    const inserted = await db
      .insert(salons)
      .values({ name, slug, phoneE164, address, status: "ACTIVE" })
      .returning({ id: salons.id });
    const created = inserted[0];
    if (!created) throw new Error(`Échec création salon seed ${slug}`);
    salonId = created.id;

    await db.insert(referralTiers).values(
      DEFAULT_REFERRAL_TIERS.map((tier) => ({
        salonId,
        validatedReferralsRequired: tier.validatedReferralsRequired,
        benefitType: "PERCENT" as const,
        benefitValue: tier.benefitValue,
        serviceScope: "HAIRCUTS",
        maxUsesPerReward: 1,
        validityDays: 30,
        sortOrder: tier.sortOrder,
      }))
    );

    const now = new Date();
    await db.insert(subscriptions).values({
      salonId,
      planCode: "TRIAL",
      status: "TRIAL",
      periodStart: now,
      periodEnd: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
      amountXaf: 0,
      notes: "Essai 14 jours (seed)",
    });
  }

  for (const [userId, role] of [
    [managerUserId, "MANAGER"],
    [employeeUserId, "EMPLOYEE"],
  ] as const) {
    const existingMembership = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.salonId, salonId), eq(memberships.userId, userId)))
      .limit(1);
    if (!existingMembership[0]) {
      await db.insert(memberships).values({ salonId, userId, role, status: "ACTIVE" });
    }
  }

  const existingSession = await db
    .select({ id: waSessions.id })
    .from(waSessions)
    .where(eq(waSessions.salonId, salonId))
    .limit(1);
  if (!existingSession[0]) {
    await db.insert(waSessions).values({ salonId, status: "DISCONNECTED", provider: "BAILEYS" });
  }

  return salonId;
}

async function ensureClient(params: {
  db: AppDatabase;
  salonId: string;
  clientNumber: number;
  firstName: string;
  lastName: string;
  phoneE164: string;
  referralCode: string;
  referredByClientId?: string;
}): Promise<string> {
  const { db, salonId, clientNumber, firstName, lastName, phoneE164, referralCode, referredByClientId } = params;
  const existing = await db
    .select({ id: clients.id })
    .from(clients)
    .where(and(eq(clients.salonId, salonId), eq(clients.phoneE164, phoneE164)))
    .limit(1);
  if (existing[0]) return existing[0].id;

  const inserted = await db
    .insert(clients)
    .values({
      salonId,
      clientNumber,
      firstName,
      lastName,
      phoneE164,
      referralCode,
      referredByClientId: referredByClientId ?? null,
      status: "ACTIVE",
    })
    .returning({ id: clients.id });

  const client = inserted[0];
  if (!client) throw new Error("Échec création cliente seed");

  await db.insert(consents).values({
    salonId,
    clientId: client.id,
    channel: "WHATSAPP",
    serviceOptIn: true,
    marketingOptIn: true,
    marketingOptInAt: new Date(),
    serviceOptInAt: new Date(),
    source: "STAFF",
  });

  if (referredByClientId) {
    const existingReferral = await db
      .select({ id: referrals.id })
      .from(referrals)
      .where(and(eq(referrals.salonId, salonId), eq(referrals.referredClientId, client.id)))
      .limit(1);
    if (!existingReferral[0]) {
      await db.insert(referrals).values({
        salonId,
        referrerClientId: referredByClientId,
        referredClientId: client.id,
        status: "PENDING",
      });
    }
  }

  // Émet une carte par programme actif du salon (jetons en clair non retournés par le seed)
  const activePrograms = await db
    .select({ id: loyaltyPrograms.id })
    .from(loyaltyPrograms)
    .where(and(eq(loyaltyPrograms.salonId, salonId), eq(loyaltyPrograms.isActive, true)));
  for (const program of activePrograms) {
    const existingCard = await db
      .select({ id: loyaltyCards.id })
      .from(loyaltyCards)
      .where(and(eq(loyaltyCards.clientId, client.id), eq(loyaltyCards.programId, program.id)))
      .limit(1);
    if (!existingCard[0]) {
      await db.insert(loyaltyCards).values({
        salonId,
        clientId: client.id,
        programId: program.id,
        publicTokenHash: require("node:crypto").createHash("sha256").update(require("node:crypto").randomBytes(48).toString("base64url")).digest("hex"),
        isActive: true,
      });
    }
  }

  return client.id;
}

export async function seedDatabase(db: AppDatabase, options: SeedOptions): Promise<SeedResult> {
  if (!options.superAdminPassword || options.superAdminPassword.length < 10) {
    throw new Error("SEED_SUPER_ADMIN_PASSWORD doit contenir au moins 10 caractères.");
  }
  if (!options.staffPassword || options.staffPassword.length < 10) {
    throw new Error("SEED_STAFF_PASSWORD doit contenir au moins 10 caractères.");
  }

  const superAdminHash = await hashPassword(options.superAdminPassword);
  const staffHash = await hashPassword(options.staffPassword);

  const superAdminId = await ensureUser({
    db,
    email: options.superAdminEmail,
    fullName: "Super Administrateur",
    phoneE164: "+24166000001",
    passwordHash: superAdminHash,
    isSuperAdmin: true,
  });

  // Salon 1 : Élégance Libreville
  const manager1 = await ensureUser({
    db,
    email: "gerant.elegance@example.com",
    fullName: "Clarisse Mba",
    phoneE164: "+24166100002",
    passwordHash: staffHash,
  });
  const employee1 = await ensureUser({
    db,
    email: "employe.elegance@example.com",
    fullName: "Grâce Nzé",
    phoneE164: "+24166100003",
    passwordHash: staffHash,
  });

  const salon1Id = await ensureSalon({
    db,
    name: "Salon Élégance Libreville",
    slug: "elegance-libreville",
    phoneE164: "+24166100001",
    address: "Boulevard de la Mer, Libreville",
    managerUserId: manager1,
    employeeUserId: employee1,
  });

  // Salon 2 : Studio Beauté Akanda
  const manager2 = await ensureUser({
    db,
    email: "gerant.akanda@example.com",
    fullName: "Mireille Ondo",
    phoneE164: "+24177100002",
    passwordHash: staffHash,
  });
  const employee2 = await ensureUser({
    db,
    email: "employe.akanda@example.com",
    fullName: "Sonia Eyenga",
    phoneE164: "+24177100003",
    passwordHash: staffHash,
  });

  const salon2Id = await ensureSalon({
    db,
    name: "Studio Beauté Akanda",
    slug: "beaute-akanda",
    phoneE164: "+24177100001",
    address: "Quartier Akanda, Libreville",
    managerUserId: manager2,
    employeeUserId: employee2,
  });

  // Services et programmes de fidélité
  for (const salonId of [salon1Id, salon2Id]) {
    const existingPrograms = await db
      .select({ id: loyaltyPrograms.id })
      .from(loyaltyPrograms)
      .where(eq(loyaltyPrograms.salonId, salonId))
      .limit(1);
    if (!existingPrograms[0]) {
      await db.insert(loyaltyPrograms).values({
        salonId,
        name: "Carte fidélité 10 passages",
        type: "STAMPS",
        stampsTarget: 10,
        rewardLabel: "1 prestation offerte au 10e passage",
        isActive: true,
      });
    }

    const existingServices = await db
      .select({ id: services.id })
      .from(services)
      .where(eq(services.salonId, salonId))
      .limit(1);
    if (!existingServices[0]) {
      await db.insert(services).values([
        { salonId, name: "Coupe / Brushing", priceXaf: 10000, durationMinutes: 60, isHaircut: true },
        { salonId, name: "Tresses / Tissage", priceXaf: 25000, durationMinutes: 180, isHaircut: false },
        { salonId, name: "Soin beauté", priceXaf: 8000, durationMinutes: 45, isHaircut: false },
      ]);
    }

    const defaultTemplates = [
      {
        code: "WELCOME",
        name: "Bienvenue",
        category: "SERVICE" as const,
        bodyFr: "Bienvenue chez {{salon}} {{prenom}} ! Votre carte de fidélité : {{lien_carte}}",
      },
      {
        code: "VISIT_THANKS",
        name: "Remerciement visite",
        category: "SERVICE" as const,
        bodyFr: "Merci pour votre visite {{prenom}} ! Il vous reste {{points_restants}} passage(s) avant votre récompense. {{lien_carte}}",
      },
      {
        code: "REFERRAL_INVITE",
        name: "Invitation parrainage",
        category: "MARKETING" as const,
        bodyFr: "{{prenom}}, parrainez une amie chez {{salon}} et recevez jusqu'à -75% sur vos coupes ! Votre code : {{code_parrainage}} — {{lien_carte}}",
      },
      {
        code: "REACTIVATION",
        name: "Relance inactivité",
        category: "MARKETING" as const,
        bodyFr: "Cela fait un moment {{prenom}} ! Votre équipe de {{salon}} vous attend. Votre carte : {{lien_carte}}",
      },
    ];

    for (const tpl of defaultTemplates) {
      const existingTpl = await db
        .select({ id: messageTemplates.id })
        .from(messageTemplates)
        .where(and(eq(messageTemplates.salonId, salonId), eq(messageTemplates.code, tpl.code)))
        .limit(1);
      if (!existingTpl[0]) {
        await db.insert(messageTemplates).values({
          salonId,
          code: tpl.code,
          name: tpl.name,
          category: tpl.category,
          bodyFr: tpl.bodyFr,
          isActive: true,
        });
      }
    }
  }

  // Clientes Salon 1 (dont un parrainage en attente)
  const c1a = await ensureClient({
    db,
    salonId: salon1Id,
    clientNumber: 1,
    firstName: "Aminata",
    lastName: "Diallo",
    phoneE164: "+24166110001",
    referralCode: "ELEGANCE1A",
  });
  await ensureClient({
    db,
    salonId: salon1Id,
    clientNumber: 2,
    firstName: "Brenda",
    lastName: "Moussavou",
    phoneE164: "+24166110002",
    referralCode: "ELEGANCE2B",
    referredByClientId: c1a,
  });
  await ensureClient({
    db,
    salonId: salon1Id,
    clientNumber: 3,
    firstName: "Chantal",
    lastName: "Bikie",
    phoneE164: "+24166110003",
    referralCode: "ELEGANCE3C",
  });

  // Clientes Salon 2 (le numéro +24166110001 figure aussi au salon 1 : autorisé car autre salon)
  const c2a = await ensureClient({
    db,
    salonId: salon2Id,
    clientNumber: 1,
    firstName: "Doris",
    lastName: "Meyo",
    phoneE164: "+24177110001",
    referralCode: "AKANDA1A",
  });
  await ensureClient({
    db,
    salonId: salon2Id,
    clientNumber: 2,
    firstName: "Estelle",
    lastName: "Ntoutoume",
    phoneE164: "+24166110001",
    referralCode: "AKANDA2B",
  });
  await ensureClient({
    db,
    salonId: salon2Id,
    clientNumber: 3,
    firstName: "Fabiola",
    lastName: "Obame",
    phoneE164: "+24177110003",
    referralCode: "AKANDA3C",
    referredByClientId: c2a,
  });

  return { salonIds: [salon1Id, salon2Id], superAdminId };
}

if (require.main === module) {
  const run = async () => {
    const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DIRECT_URL (ou DATABASE_URL) est requise pour exécuter le seed.");
    }
    const superAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL ?? "admin@fidelisalon.local";
    const superAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD ?? "";
    const staffPassword = process.env.SEED_STAFF_PASSWORD ?? "";

    await runMigrations(connectionString);

    const pool = new Pool({
      connectionString,
      max: 2,
      connectionTimeoutMillis: 30_000,
      ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : false,
    });

    try {
      const db = drizzle(pool) as unknown as AppDatabase;
      const result = await seedDatabase(db, { superAdminEmail, superAdminPassword, staffPassword });
      console.log("Seed terminé avec succès :", JSON.stringify(result, null, 2));
      console.log(`Super admin : ${superAdminEmail}`);
      console.log("Comptes staff de démonstration :");
      console.log("  - gerant.elegance@example.com (gérant salon Élégance Libreville)");
      console.log("  - employe.elegance@example.com (employée salon Élégance Libreville)");
      console.log("  - gerant.akanda@example.com (gérant salon Studio Beauté Akanda)");
      console.log("  - employe.akanda@example.com (employée salon Studio Beauté Akanda)");
      console.log("Mot de passe staff : valeur de SEED_STAFF_PASSWORD (non affiché).");
    } finally {
      await pool.end();
    }
  };

  run().catch((error) => {
    console.error("Échec du seed :", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
