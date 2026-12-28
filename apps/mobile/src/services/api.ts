import * as SecureStore from "expo-secure-store";

const API_BASE =
  process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000";

const TOKEN_KEY = "fideli_access_token";

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    isSuperAdmin: boolean;
    memberships: Array<{
      membershipId: string;
      salonId: string;
      salonName: string;
      salonStatus: string;
      role: string;
      status: string;
    }>;
  };
}

export async function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setAccessToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearAccessToken(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function request(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const token = await getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return fetch(`${API_BASE}${input.toString()}`, { ...init, headers });
}

export const api = {
  login: (identifier: string, password: string) =>
    request("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    }).then(async (r) => {
      if (!r.ok) throw new Error("Identifiants incorrects");
      const data: LoginResponse = await r.json();
      await setAccessToken(data.accessToken);
      return data;
    }),

  get: (path: string) => request(path),

  post: (path: string, body: unknown) =>
    request(path, { method: "POST", body: JSON.stringify(body) }),

  patch: (path: string, body: unknown) =>
    request(path, { method: "PATCH", body: JSON.stringify(body) }),

  delete: (path: string) => request(path, { method: "DELETE" }),
};
