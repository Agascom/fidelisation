/**
 * Client HTTP de l'espace Super Admin FideliSalon.
 *
 * - Jeton d'accès court (Bearer) + refresh token opaque rotatif.
 * - Session persistée dans localStorage (navigateur du super admin uniquement).
 * - Rafraîchissement automatique et unique sur réponse 401.
 */

import { describeNetworkError, getApiUrl, setApiUrl } from "../apiConfig";

export { getApiUrl, setApiUrl };

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSeconds: number;
  refreshExpiresAt?: string;
}

export interface AuthMembership {
  membershipId: string;
  salonId: string;
  salonName: string;
  salonStatus: string;
  role: string;
  status: string;
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phoneE164: string | null;
  isSuperAdmin: boolean;
  status: string;
  memberships: AuthMembership[];
}

export interface AdminSession {
  user: AuthUser;
  tokens: AuthTokens;
}

const STORAGE_KEY = "fideli.superadmin.session";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStoredSession(): AdminSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      isRecord(parsed) &&
      isRecord(parsed.user) &&
      isRecord(parsed.tokens) &&
      typeof parsed.tokens.accessToken === "string" &&
      typeof parsed.tokens.refreshToken === "string"
    ) {
      return parsed as unknown as AdminSession;
    }
    return null;
  } catch {
    return null;
  }
}

let currentSession: AdminSession | null = readStoredSession();
const listeners = new Set<() => void>();

function persistSession(next: AdminSession | null): void {
  currentSession = next;
  try {
    if (next) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Stockage local indisponible (navigation privée) : la session reste en mémoire.
  }
  for (const listener of listeners) listener();
}

export function getSession(): AdminSession | null {
  return currentSession;
}

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.code ? `${error.message} (${error.code})` : error.message;
  }
  if (error instanceof Error) return error.message;
  return String(error);
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type QueryValue = string | number | boolean | undefined | null;
export type QueryParams = Record<string, QueryValue>;

export interface RequestOptions {
  body?: unknown;
  query?: QueryParams;
  /** false pour les routes publiques (login, refresh, logout, carte publique). */
  auth?: boolean;
  headers?: Record<string, string>;
}

export function buildUrl(path: string, query?: QueryParams): string {
  const base = /^https?:\/\//i.test(path) ? path : `${getApiUrl()}${path}`;
  if (!query) return base;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  if (!qs) return base;
  return `${base}${base.includes("?") ? "&" : "?"}${qs}`;
}

async function performFetch(
  method: HttpMethod,
  path: string,
  options: RequestOptions,
  accessToken: string | undefined
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers ?? {}),
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.auth !== false && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    throw new Error(describeNetworkError(getApiUrl(), error));
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let code = `HTTP_${res.status}`;
  let message = `Erreur HTTP ${res.status}`;
  try {
    const text = await res.text();
    if (text) {
      const payload: unknown = JSON.parse(text);
      if (isRecord(payload)) {
        const errValue = payload.error;
        if (isRecord(errValue)) {
          if (typeof errValue.code === "string") code = errValue.code;
          if (typeof errValue.message === "string") message = errValue.message;
        } else if (typeof errValue === "string") {
          message = errValue;
        } else if (typeof payload.message === "string") {
          message = payload.message;
        }
      }
    }
  } catch {
    // Corps non JSON : on conserve le message générique.
  }
  return new ApiError(res.status, code, message);
}

let refreshInFlight: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  const session = currentSession;
  if (!session) return false;

  refreshInFlight = (async () => {
    try {
      const res = await performFetch(
        "POST",
        "/api/v1/auth/refresh",
        { body: { refreshToken: session.tokens.refreshToken }, auth: false },
        undefined
      );
      if (!res.ok) return false;
      const data: unknown = await res.json();
      if (!isRecord(data) || !isRecord(data.tokens)) return false;
      const tokens = data.tokens as unknown as AuthTokens;
      if (typeof tokens.accessToken !== "string" || typeof tokens.refreshToken !== "string") {
        return false;
      }
      const user = isRecord(data.user) ? (data.user as unknown as AuthUser) : session.user;
      persistSession({ user, tokens });
      return true;
    } catch {
      return false;
    }
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

async function authenticatedFetch(
  method: HttpMethod,
  path: string,
  options: RequestOptions
): Promise<Response> {
  const useAuth = options.auth !== false;
  let res = await performFetch(method, path, options, currentSession?.tokens.accessToken);

  if (res.status === 401 && useAuth && currentSession) {
    const refreshed = await refreshSession();
    if (refreshed) {
      res = await performFetch(method, path, options, currentSession?.tokens.accessToken);
    } else if (res.status === 401) {
      // Session expirée ou révoquée : on déconnecte proprement l'interface.
      persistSession(null);
    }
  }
  return res;
}

/** Exécute une requête API et renvoie le JSON typé (lève ApiError en cas d'échec). */
export async function apiRequest<T>(
  method: HttpMethod,
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const res = await authenticatedFetch(method, path, options);
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

export interface RawApiResult {
  ok: boolean;
  status: number;
  contentType: string;
  body: string;
}

/** Requête brute (explorateur d'API) : renvoie le corps texte sans lever d'exception HTTP. */
export async function apiRequestRaw(
  method: HttpMethod,
  path: string,
  options: RequestOptions = {}
): Promise<RawApiResult> {
  const res = await authenticatedFetch(method, path, options);
  const text = await res.text();
  return {
    ok: res.ok,
    status: res.status,
    contentType: res.headers.get("content-type") ?? "",
    body: text,
  };
}

/** Télécharge un fichier protégé par l'API (export RGPD, etc.). */
export async function apiDownload(path: string, query?: QueryParams): Promise<void> {
  const res = await authenticatedFetch("GET", path, { query });
  if (!res.ok) throw await parseError(res);
  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") ?? "";
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(disposition);
  const filename = match && match[1] ? decodeURIComponent(match[1].replace(/"/g, "").trim()) : "export.json";
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Indique s'il n'existe encore aucun super administrateur (première installation). */
export async function getSetupStatus(): Promise<{ needsSetup: boolean }> {
  const data = await apiRequest<{ needsSetup?: unknown }>("GET", "/api/v1/auth/setup-status", {
    auth: false,
  });
  return { needsSetup: data.needsSetup === true };
}

/** Première installation : crée le premier compte super administrateur et ouvre sa session. */
export async function setupSuperAdmin(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AdminSession> {
  const data = await apiRequest<{ user: AuthUser; tokens: AuthTokens }>("POST", "/api/v1/auth/setup", {
    auth: false,
    body: input,
    headers: { "X-Device-Name": "FideliSalon Super Admin Web" },
  });
  const session: AdminSession = { user: data.user, tokens: data.tokens };
  persistSession(session);
  return session;
}

/** Connexion super admin (email ou téléphone + mot de passe). */
export async function login(identifier: string, password: string): Promise<AdminSession> {
  const data = await apiRequest<{ user: AuthUser; tokens: AuthTokens }>("POST", "/api/v1/auth/login", {
    auth: false,
    body: { identifier, password },
    headers: { "X-Device-Name": "FideliSalon Super Admin Web" },
  });
  const session: AdminSession = { user: data.user, tokens: data.tokens };
  persistSession(session);
  return session;
}

/** Déconnexion : révoque le refresh token courant puis efface la session locale. */
export async function logout(): Promise<void> {
  const session = currentSession;
  if (!session) return;
  try {
    await apiRequest("POST", "/api/v1/auth/logout", {
      auth: false,
      body: { refreshToken: session.tokens.refreshToken },
    });
  } catch {
    // On efface la session locale même si la révocation serveur échoue.
  }
  persistSession(null);
}

/** Déconnexion de toutes les sessions de l'utilisateur. */
export async function logoutAll(): Promise<void> {
  await apiRequest("POST", "/api/v1/auth/logout-all", {});
  persistSession(null);
}

/** Recharge le profil utilisateur (GET /auth/me) et met à jour la session. */
export async function reloadMe(): Promise<AuthUser> {
  const data = await apiRequest<{ user: AuthUser }>("GET", "/api/v1/auth/me", {});
  if (currentSession) persistSession({ user: data.user, tokens: currentSession.tokens });
  return data.user;
}

/** Change le mot de passe de l'utilisateur connecté. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await apiRequest("POST", "/api/v1/auth/password/change", {
    body: { currentPassword, newPassword },
  });
}
