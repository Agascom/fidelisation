import { describe, expect, it } from "vitest";
import {
  AppError,
  createClientSchema,
  createSalonSchema,
  isValidE164,
  loginSchema,
  normalizeEmail,
  normalizePhoneE164,
} from "../src";

describe("normalizePhoneE164 (plan gabonais ITU 2019 + international)", () => {
  it("produit la MÊME clé E.164 canonique quel que soit le format local saisi", () => {
    // Ancien format mobile 7 chiffres NSN : 0 + 6 61 23 45
    expect(normalizePhoneE164("06 61 23 45")).toBe("+2416612345");
    expect(normalizePhoneE164("06612345")).toBe("+2416612345");
    expect(normalizePhoneE164("+2416612345")).toBe("+2416612345");

    // Nouveau format post-2019 : NSN 8 chiffres (66 11 11 11)
    expect(normalizePhoneE164("066 11 11 11")).toBe("+24166111111");
    expect(normalizePhoneE164("066111111")).toBe("+24166111111");
    expect(normalizePhoneE164("+241 66 11 11 11")).toBe("+24166111111");
    expect(normalizePhoneE164("24166111111")).toBe("+24166111111");
    expect(normalizePhoneE164("0024166111111")).toBe("+24166111111");
    expect(normalizePhoneE164("+241 066 11 11 11")).toBe("+24166111111");

    // Ligne fixe Gabon Telecom : 011 44 12 34 -> NSN 11441234
    expect(normalizePhoneE164("011 44 12 34")).toBe("+24111441234");
    expect(normalizePhoneE164("+241 11 44 12 34")).toBe("+24111441234");

    // Airtel 077 -> NSN 8 chiffres
    expect(normalizePhoneE164("077 12 34 56")).toBe("+24177123456");
  });

  it("conserve les numéros internationaux valides au format E.164", () => {
    expect(normalizePhoneE164("+33 6 12 34 56 78")).toBe("+33612345678");
    expect(normalizePhoneE164("+1 212 555 0100")).toBe("+12125550100");
  });

  it("rejette les numéros invalides, trop courts ou contenant des lettres", () => {
    expect(normalizePhoneE164("")).toBeNull();
    expect(normalizePhoneE164("123")).toBeNull();
    expect(normalizePhoneE164("06123")).toBeNull();
    expect(normalizePhoneE164("06 69 99 88 77")).toBeNull(); // 10 chiffres : invalide
    expect(normalizePhoneE164("+0123456789")).toBeNull();
    expect(normalizePhoneE164("06 61 23 45 poste 12")).toBeNull();
  });

  it("valide le format E.164 générique et normalise les emails", () => {
    expect(isValidE164("+24166111111")).toBe(true);
    expect(isValidE164("066111111")).toBe(false);
    expect(normalizeEmail("  Gerant@Salon.COM ")).toBe("gerant@salon.com");
  });
});

describe("Schémas Zod partagés", () => {
  it("valide la création de client et transforme le téléphone en E.164 canonique", () => {
    const parsed = createClientSchema.parse({
      firstName: "Aminata",
      phone: "066 61 23 45", // 9 chiffres : NSN 6612345 ? Non : 066612345 -> NSN 66612345 (8 chiffres)
      consentMarketing: true,
    });
    expect(parsed.phone).toBe(normalizePhoneE164("066 61 23 45"));
    expect(isValidE164(parsed.phone)).toBe(true);
    expect(parsed.consentService).toBe(true);
    expect(parsed.consentMarketing).toBe(true);
  });

  it("rejette un salonId injecté dans le corps (strict)", () => {
    const result = createClientSchema.safeParse({
      firstName: "Test",
      phone: "066111111",
      salonId: "11111111-1111-4111-8111-111111111111",
    });
    expect(result.success).toBe(false);
  });

  it("exige un mot de passe d'au moins 10 caractères à la création de salon", () => {
    const result = createSalonSchema.safeParse({
      name: "Salon Test",
      slug: "salon-test",
      manager: { fullName: "Test", email: "t@t.com", password: "court" },
    });
    expect(result.success).toBe(false);
  });

  it("valide un payload de login valide", () => {
    const parsed = loginSchema.parse({ identifier: "gerant@salon.com", password: "secret12345" });
    expect(parsed.identifier).toBe("gerant@salon.com");
  });

  it("AppError conserve statusCode, code anglais et message français", () => {
    const err = AppError.forbidden("TENANT_ACCESS_DENIED", "Vous n'appartenez pas à ce salon.");
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe("TENANT_ACCESS_DENIED");
    expect(err.message).toContain("salon");
  });
});
