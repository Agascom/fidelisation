import { getApiUrl } from "@/apiConfig";
import type {
  AuthTokens,
  LoginCredentials,
  User,
  Salon,
  SalonMember,
  Client,
  LoyaltyCard,
  Service,
  Appointment,
  PassPlan,
  ClientPass,
  StatsSummary,
  Visit,
} from "@/types";

interface ApiClientOptions {
  baseUrl?: string;
}

class ApiClient {
  baseUrl: string;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private refreshPromise: Promise<string | null> | null = null;
  private onTokenChange: ((tokens: AuthTokens | null) => void) | null = null;
  private storedUser: User | null = null;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = options.baseUrl || getApiUrl();
    this.loadStoredTokens();
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, "");
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  private loadStoredTokens(): void {
    try {
      const raw = window.localStorage.getItem("fideli.tokens");
      if (raw) {
        const parsed = JSON.parse(raw) as AuthTokens;
        this.accessToken = parsed.accessToken ?? null;
        this.refreshToken = parsed.refreshToken ?? null;
      }
      const userRaw = window.localStorage.getItem("fideli.user");
      if (userRaw) {
        this.storedUser = JSON.parse(userRaw) as User;
      }
    } catch {
      // Stockage indisponible ou corrompu : on ignore.
    }
  }

  private saveTokens(tokens: AuthTokens | null): void {
    try {
      if (tokens) {
        window.localStorage.setItem("fideli.tokens", JSON.stringify(tokens));
      } else {
        window.localStorage.removeItem("fideli.tokens");
      }
    } catch {
      // Ignorer les erreurs de stockage.
    }
    this.accessToken = tokens?.accessToken ?? null;
    this.refreshToken = tokens?.refreshToken ?? null;
    this.onTokenChange?.(tokens);
  }

  private saveUser(user: User | null): void {
    try {
      if (user) {
        window.localStorage.setItem("fideli.user", JSON.stringify(user));
        this.storedUser = user;
      } else {
        window.localStorage.removeItem("fideli.user");
        this.storedUser = null;
      }
    } catch {
      // Ignorer.
    }
  }

  setOnTokenChange(callback: (tokens: AuthTokens | null) => void): void {
    this.onTokenChange = callback;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getUser(): User | null {
    return this.storedUser;
  }

  async request<T>(
    input: string,
    init: RequestInit = {},
    retried = false
  ): Promise<T> {
    const url = input.startsWith("http") ? input : `${this.baseUrl}${input}`;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string>),
    };

    if (this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    const response = await fetch(url, {
      ...init,
      headers,
    });

    // Si 401, tenter un renouvellement du jeton d'accès une seule fois.
    if (response.status === 401 && this.refreshToken && !retried) {
      const newAccess = await this.refreshAccess();
      if (newAccess) {
        return this.request<T>(input, init, true);
      }
      this.signOut();
      throw new Error("SESSION_EXPIRED");
    }

    if (!response.ok) {
      const body = await this.parseErrorBody(response);
      throw new ApiError(response.status, body.code, body.message, body.details, body.requestId);
    }

    if (response.status === 204 || response.status === 205) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  private async parseErrorBody(response: Response): Promise<{
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  }> {
    try {
      const json = await response.json();
      const error = json.error || {};
      return {
        code: error.code || "API_ERROR",
        message: error.message || "Erreur API.",
        details: error.details,
        requestId: error.requestId,
      };
    } catch {
      return {
        code: "API_ERROR",
        message: `Erreur HTTP ${response.status}.`,
      };
    }
  }

  async refreshAccess(): Promise<string | null> {
    if (this.refreshPromise) return this.refreshPromise;

    this.refreshPromise = (async () => {
      try {
        const response = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: this.refreshToken }),
        });

        if (!response.ok) {
          this.saveTokens(null);
          return null;
        }

        const data = (await response.json()) as {
          tokens: AuthTokens;
          user: User;
        };

        this.saveTokens(data.tokens);
        this.saveUser(data.user);
        return data.tokens.accessToken;
      } catch {
        this.saveTokens(null);
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  signOut(): void {
    this.saveTokens(null);
    this.saveUser(null);
    this.accessToken = null;
    this.refreshToken = null;
  }

  async login(credentials: LoginCredentials): Promise<{ user: User; tokens: AuthTokens }> {
    const data = await this.request<{ user: User; tokens: AuthTokens }>(
      "/api/v1/auth/login",
      {
        method: "POST",
        body: JSON.stringify(credentials),
      }
    );
    this.saveTokens(data.tokens);
    this.saveUser(data.user);
    return data;
  }

  async setupFirstSuperAdmin(data: {
    fullName: string;
    email: string;
    password: string;
  }): Promise<{ user: User; tokens: AuthTokens }> {
    const result = await this.request<{ user: User; tokens: AuthTokens }>(
      "/api/v1/auth/setup",
      {
        method: "POST",
        body: JSON.stringify(data),
      }
    );
    this.saveTokens(result.tokens);
    this.saveUser(result.user);
    return result;
  }

  async logout(): Promise<void> {
    try {
      if (this.refreshToken) {
        await this.request("/api/v1/auth/logout", {
          method: "POST",
          body: JSON.stringify({ refreshToken: this.refreshToken }),
        });
      }
    } catch {
      // Ignorer les erreurs lors de la déconnexion.
    }
    this.signOut();
  }

  async logoutAll(): Promise<void> {
    try {
      await this.request("/api/v1/auth/logout-all", {
        method: "POST",
      });
    } catch {
      // Ignorer.
    }
    this.signOut();
  }

  async me(): Promise<User> {
    const user = await this.request<User>("/api/v1/auth/me");
    this.saveUser(user);
    return user;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.request("/api/v1/auth/password/change", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }

  // ---------- Salons ----------
  async getSalons(params?: {
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return this.request<{
      data: Array<Salon & { membershipCount?: number }>;
      pagination: { page: number; limit: number; total: number };
    }>(`/api/v1/admin/salons?${qs.toString()}`);
  }

  async createSalon(data: {
    name: string;
    slug?: string;
    address?: string;
    phone?: string;
    email?: string;
    managerEmail?: string;
    managerName?: string;
    managerPassword?: string;
  }) {
    return this.request<{ salon: Salon }>("/api/v1/admin/salons", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getSalon(salonId: string) {
    return this.request<{ salon: Salon }>(`/api/v1/salons/${salonId}`);
  }

  async updateSalon(salonId: string, data: Partial<{
    name: string;
    address: string;
    phone: string;
    email: string;
  }>) {
    return this.request<{ salon: Salon }>(`/api/v1/salons/${salonId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async updateSalonStatus(salonId: string, status: "ACTIVE" | "SUSPENDED") {
    return this.request<{ salon: Salon }>(`/api/v1/admin/salons/${salonId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  }

  // ---------- Membres du salon ----------
  async getMemberships(salonId: string) {
    return this.request<{ data: SalonMember[] }>(
      `/api/v1/salons/${salonId}/memberships`
    );
  }

  async createMembership(salonId: string, data: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    role: "MANAGER" | "EMPLOYEE";
  }) {
    return this.request<{ membership: SalonMember; user: { id: string; email: string; fullName: string } }>(
      `/api/v1/salons/${salonId}/memberships`,
      {
        method: "POST",
        body: JSON.stringify(data),
      }
    );
  }

  async updateMembership(salonId: string, membershipId: string, data: {
    role?: "MANAGER" | "EMPLOYEE";
    status?: "ACTIVE" | "SUSPENDED" | "REVOKED";
  }) {
    return this.request<{ membership: SalonMember }>(
      `/api/v1/salons/${salonId}/memberships/${membershipId}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      }
    );
  }

  // ---------- Clients ----------
  async getClients(salonId: string, params?: {
    search?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return this.request<{
      data: Client[];
      pagination: { page: number; limit: number; total: number };
    }>(`/api/v1/salons/${salonId}/clients?${qs.toString()}`);
  }

  async getClient(salonId: string, clientId: string) {
    return this.request<{ client: Client }>(
      `/api/v1/salons/${salonId}/clients/${clientId}`
    );
  }

  async createClient(salonId: string, data: {
    firstName: string;
    lastName: string;
    phone: string;
    birthdayMonth?: number;
    birthdayDay?: number;
    consentService?: boolean;
    consentMarketing?: boolean;
    referralCodeUsed?: string;
  }) {
    return this.request<{ client: Client }>(`/api/v1/salons/${salonId}/clients`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateClient(salonId: string, clientId: string, data: Partial<{
    firstName: string;
    lastName: string;
    phone: string;
    birthdayMonth: number;
    birthdayDay: number;
    consentService: boolean;
    consentMarketing: boolean;
    status: "ACTIVE" | "ARCHIVED";
  }>) {
    return this.request<{ client: Client }>(
      `/api/v1/salons/${salonId}/clients/${clientId}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      }
    );
  }

  async anonymizeClient(salonId: string, clientId: string) {
    return this.request<{ client: Client }>(
      `/api/v1/salons/${salonId}/clients/${clientId}`,
      { method: "DELETE" }
    );
  }

  // ---------- Cartes de fidélité ----------
  async getClientCards(salonId: string, clientId: string) {
    return this.request<{ data: LoyaltyCard[] }>(
      `/api/v1/salons/${salonId}/clients/${clientId}/cards`
    );
  }

  async createClientCard(salonId: string, clientId: string, data: {
    programId: string;
  }) {
    return this.request<{ card: LoyaltyCard }>(
      `/api/v1/salons/${salonId}/clients/${clientId}/cards`,
      { method: "POST", body: JSON.stringify(data) }
    );
  }

  // ---------- Prestations ----------
  async getServices(salonId: string) {
    return this.request<{ data: Service[] }>(
      `/api/v1/salons/${salonId}/catalog/services`
    );
  }

  async createService(salonId: string, data: {
    name: string;
    description?: string;
    category?: string;
    priceXaf: number;
    durationMinutes: number;
    isHaircut?: boolean;
  }) {
    return this.request<{ service: Service }>(
      `/api/v1/salons/${salonId}/catalog/services`,
      { method: "POST", body: JSON.stringify(data) }
    );
  }

  async updateService(salonId: string, serviceId: string, data: Partial<{
    name: string;
    description: string;
    category: string;
    priceXaf: number;
    durationMinutes: number;
    isHaircut: boolean;
  }>) {
    return this.request<{ service: Service }>(
      `/api/v1/salons/${salonId}/catalog/services/${serviceId}`,
      { method: "PATCH", body: JSON.stringify(data) }
    );
  }

  // ---------- Rendez-vous ----------
  async getAppointments(salonId: string, params?: {
    date?: string;
    assignedMembershipId?: string;
    clientId?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.date) qs.set("date", params.date);
    if (params?.assignedMembershipId) qs.set("assignedMembershipId", params.assignedMembershipId);
    if (params?.clientId) qs.set("clientId", params.clientId);
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return this.request<{
      data: Appointment[];
      pagination: { page: number; limit: number; total: number };
    }>(`/api/v1/salons/${salonId}/appointments?${qs.toString()}`);
  }

  async createAppointment(salonId: string, data: {
    clientId: string;
    assignedMembershipId?: string;
    serviceId?: string;
    startsAt: string;
    endsAt?: string;
    notes?: string;
  }) {
    return this.request<{ appointment: Appointment }>(
      `/api/v1/salons/${salonId}/appointments`,
      { method: "POST", body: JSON.stringify(data) }
    );
  }

  async updateAppointmentStatus(
    salonId: string,
    appointmentId: string,
    status: "BOOKED" | "CONFIRMED" | "CANCELLED" | "DONE" | "NO_SHOW"
  ) {
    return this.request<{ appointment: Appointment }>(
      `/api/v1/salons/${salonId}/appointments/${appointmentId}/status`,
      { method: "PATCH", body: JSON.stringify({ status }) }
    );
  }

  async getAvailableSlots(salonId: string, date: string, options?: {
    assignedMembershipId?: string;
    serviceId?: string;
    slotMinutes?: number;
    openTime?: string;
    closeTime?: string;
  }) {
    const qs = new URLSearchParams({ date });
    if (options?.assignedMembershipId) qs.set("assignedMembershipId", options.assignedMembershipId);
    if (options?.serviceId) qs.set("serviceId", options.serviceId);
    if (options?.slotMinutes) qs.set("slotMinutes", String(options.slotMinutes));
    if (options?.openTime) qs.set("openTime", options.openTime);
    if (options?.closeTime) qs.set("closeTime", options.closeTime);
    return this.request<{
      date: string;
      slotMinutes: number;
      slots: Array<{ start: string; end: string; available: boolean }>;
    }>(`/api/v1/salons/${salonId}/appointments/available-slots?${qs.toString()}`);
  }

  // ---------- Forfaits ----------
  async getPassPlans(salonId: string, includeInactive = false) {
    const qs = new URLSearchParams();
    if (includeInactive) qs.set("includeInactive", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<{ data: PassPlan[] }>(
      `/api/v1/salons/${salonId}/pass-plans${suffix}`
    );
  }

  async getClientPasses(salonId: string, clientId: string) {
    return this.request<{
      data: ClientPass[];
      pagination: { page: number; limit: number; total: number };
    }>(`/api/v1/salons/${salonId}/clients/${clientId}/passes`);
  }

  async activatePassForClient(salonId: string, clientId: string, data: {
    planId: string;
    priceXaf?: number;
  }) {
    return this.request<{ pass: ClientPass }>(
      `/api/v1/salons/${salonId}/clients/${clientId}/passes`,
      { method: "POST", body: JSON.stringify(data) }
    );
  }

  async getPassDetails(salonId: string, passId: string) {
    return this.request<{ pass: ClientPass }>(
      `/api/v1/salons/${salonId}/passes/${passId}`
    );
  }

  async consumePassSession(salonId: string, clientId: string, passId: string, data?: {
    sessions?: number;
    reason?: string;
  }) {
    return this.request<{ pass: ClientPass; transaction?: unknown }>(
      `/api/v1/salons/${salonId}/clients/${clientId}/passes/${passId}/consume`,
      { method: "POST", body: JSON.stringify({ sessions: data?.sessions ?? 1, ...(data?.reason ? { reason: data.reason } : {}) }) }
    );
  }

  async giftPassSessions(salonId: string, clientId: string, passId: string, data: {
    sessions: number;
    reason: string;
  }) {
    return this.request<{ pass: ClientPass; transaction?: unknown }>(
      `/api/v1/salons/${salonId}/clients/${clientId}/passes/${passId}/gift`,
      { method: "POST", body: JSON.stringify(data) }
    );
  }

  async extendPass(salonId: string, clientId: string, passId: string, data: {
    additionalDays: number;
    reason?: string;
  }) {
    return this.request<{ pass: ClientPass; transaction?: unknown }>(
      `/api/v1/salons/${salonId}/clients/${clientId}/passes/${passId}/extend`,
      { method: "POST", body: JSON.stringify(data) }
    );
  }

  async cancelPass(salonId: string, clientId: string, passId: string, data: {
    reason: string;
  }) {
    return this.request<{ pass: ClientPass; transaction?: unknown }>(
      `/api/v1/salons/${salonId}/clients/${clientId}/passes/${passId}/cancel`,
      { method: "POST", body: JSON.stringify(data) }
    );
  }

  async getSalonPasses(salonId: string, params?: {
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return this.request<{
      data: ClientPass[];
      pagination: { page: number; limit: number; total: number };
    }>(`/api/v1/salons/${salonId}/passes?${qs.toString()}`);
  }

  // ---------- Statistiques ----------
  async getDashboardStats(salonId: string) {
    return this.request<StatsSummary>(`/api/v1/salons/${salonId}/dashboard/summary`);
  }

  async getStats(salonId: string, params?: { period?: string }) {
    const qs = new URLSearchParams();
    if (params?.period) qs.set("period", params.period);
    return this.request<unknown>(`/api/v1/stats?${qs.toString()}`, {
      headers: { "X-Salon-Id": salonId },
    });
  }

  // ---------- Abonnements ----------
  async getSubscription(salonId: string) {
    return this.request<{ subscription: unknown }>(
      `/api/v1/salons/${salonId}/subscription`
    );
  }

  async updateSubscription(salonId: string, data: {
    plan: string;
    status: string;
    amountXaf: number;
    startDate: string;
    endDate: string;
  }) {
    return this.request<{ subscription: unknown }>(
      `/api/v1/salons/${salonId}/subscription`,
      { method: "PUT", body: JSON.stringify(data) }
    );
  }

  // ---------- Visites ----------
  async getVisits(salonId: string, params?: {
    clientId?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.clientId) qs.set("clientId", params.clientId);
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return this.request<{
      data: Visit[];
      pagination: { page: number; limit: number; total: number };
    }>(`/api/v1/salons/${salonId}/visits?${qs.toString()}`);
  }
}

export type { AuthTokens, User } from "@/types";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
    public requestId?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const apiClient = new ApiClient();
