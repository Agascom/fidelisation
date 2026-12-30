export interface FideliRuntimeConfig {
  apiUrl?: string;
}

declare global {
  interface Window {
    FIDELI_CONFIG?: FideliRuntimeConfig;
  }
}

const STORAGE_KEY = "fideli.apiUrl";

function cleanUrl(value: string | undefined | null): string {
  return (value ?? "").trim().replace(/\/+$/, "");
}

function readStoredApiUrl(): string {
  try {
    return cleanUrl(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return "";
  }
}

function readRuntimeApiUrl(): string {
  return typeof window !== "undefined" ? cleanUrl(window.FIDELI_CONFIG?.apiUrl) : "";
}

function readBuildApiUrl(): string {
  return cleanUrl(import.meta.env.VITE_PUBLIC_API_URL as string | undefined);
}

/**
 * Adresse de l'API utilisée par le frontend.
 * Priorité : adresse saisie dans la console (localStorage) > `config.js` déployé avec le site
 * > variable de build VITE_PUBLIC_API_URL > http://localhost:3000.
 */
export function getApiUrl(): string {
  return readStoredApiUrl() || readRuntimeApiUrl() || readBuildApiUrl() || "http://localhost:3000";
}

/** Enregistre (ou efface si vide) l'adresse de l'API dans le navigateur. */
export function setApiUrl(value: string): void {
  const cleaned = cleanUrl(value);
  try {
    if (cleaned) window.localStorage.setItem(STORAGE_KEY, cleaned);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Stockage indisponible (navigation privée) : l'adresse reste celle par défaut.
  }
}

/**
 * Transforme une erreur réseau brute (`Failed to fetch`) en message actionnable
 * indiquant l'adresse API réellement appelée.
 */
export function describeNetworkError(url: string, error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  const pageProtocol = typeof window !== "undefined" ? window.location.protocol : "";
  if (pageProtocol === "https:" && /^http:\/\//i.test(url)) {
    return `L'API FideliSalon (${url}) est en HTTP alors que cette page est en HTTPS : le navigateur bloque l'appel. Utilisez une adresse API en HTTPS (fichier config.js ou écran de connexion super admin).`;
  }
  return `Impossible de joindre l'API FideliSalon (${url}). Vérifiez que l'API est démarrée, que l'adresse est correcte (fichier config.js ou écran de connexion super admin) et que l'origine du site figure dans CORS_ORIGINS. Détail : ${detail}`;
}
