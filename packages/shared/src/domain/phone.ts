import { parsePhoneNumberFromString } from "libphonenumber-js";

const E164_REGEX = /^\+[1-9]\d{7,14}$/;

/**
 * Normalise un numéro de téléphone vers le format E.164 canonique (+241... pour le Gabon).
 *
 * Plan gabonais (UIT / libphonenumber, réforme 2019) :
 * - Le numéro national significatif (NSN) après +241 est de 8 chiffres (ex. 66 11 11 11)
 *   et le "0" initial est un préfixe trunk national non composé à l'international.
 * - Les anciens mobiles à 7 chiffres NSN (ex. 06 61 23 45 -> NSN 6612345) restent acceptés.
 * - Afin d'éviter les doublons en base, "06 61 23 45", "06612345" et "+2416612345"
 *   sont TOUS canonicalisés vers la même clé "+2416612345", et "066 11 11 11" comme
 *   "+241 66 11 11 11" vers "+24166111111".
 *
 * Les numéros internationaux valides hors Gabon (+33..., etc.) sont conservés en E.164 strict.
 */
export function normalizePhoneE164(input: string, defaultCountryCode = "241"): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Sécurité : interdit les extensions ou chaînes contenant des lettres
  if (/[a-zA-Z]/.test(trimmed)) return null;

  const parsed = defaultCountryCode === "241"
    ? parsePhoneNumberFromString(trimmed, { defaultCountry: "GA", extract: false })
    : parsePhoneNumberFromString(trimmed, { extract: false });

  if (!parsed || !parsed.isValid()) {
    return null;
  }

  if (parsed.countryCallingCode === "241") {
    const afterCc = parsed.number.slice(4); // retire "+241"
    const nsn = afterCc.startsWith("0") ? afterCc.slice(1) : afterCc;
    const canonical = parsePhoneNumberFromString(nsn, "GA");
    if (canonical && canonical.isValid() && canonical.nationalNumber === nsn) {
      return canonical.number;
    }
    return null;
  }

  return isValidE164(parsed.number) ? parsed.number : null;
}

export function isValidE164(phone: string): boolean {
  return E164_REGEX.test(phone);
}

export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}
