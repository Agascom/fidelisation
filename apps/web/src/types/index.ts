export type UserRole = "SUPER_ADMIN" | "MANAGER" | "EMPLOYEE";

export interface User {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  role: UserRole;
  isSuperAdmin: boolean;
  memberships?: Membership[];
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginCredentials {
  identifier: string;
  password: string;
}

export interface AuthState {
  user: User | null;
  tokens: AuthTokens | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export interface Salon {
  id: string;
  name: string;
  slug?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  status: "ACTIVE" | "SUSPENDED";
  settingsJson?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

/** Adhésion telle que retournée par `/auth/me` (AuthMembershipDto). */
export interface Membership {
  membershipId: string;
  salonId: string;
  salonName: string;
  salonStatus: string;
  role: "MANAGER" | "EMPLOYEE";
  status: "ACTIVE" | "SUSPENDED" | "REVOKED";
}

/** Membre du salon tel que retourné par `GET /salons/:id/memberships`. */
export interface SalonMember {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phoneE164?: string | null;
  role: "MANAGER" | "EMPLOYEE";
  status: "ACTIVE" | "SUSPENDED" | "REVOKED";
  createdAt: string;
}

export interface Client {
  id: string;
  salonId: string;
  clientNumber: string;
  firstName: string;
  lastName: string;
  phoneE164: string;
  clientNumberDisplay?: string;
  birthdayMonth?: number | null;
  birthdayDay?: number | null;
  consentService: boolean;
  consentMarketing: boolean;
  status: "ACTIVE" | "ARCHIVED" | "ANONYMIZED";
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyCard {
  id: string;
  clientId: string;
  salonId: string;
  programId: string;
  currentStamps: number;
  currentPoints: number;
  rewardsEarned: number;
  tokenRevokedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Service {
  id: string;
  salonId: string;
  name: string;
  description?: string | null;
  category?: string | null;
  priceXaf: number;
  durationMinutes: number;
  isHaircut: boolean;
  relanceDelayDays?: number | null;
  createdAt: string;
  updatedAt: string;
}

export type AppointmentStatusValue = "BOOKED" | "CONFIRMED" | "CANCELLED" | "DONE" | "NO_SHOW";

export interface AppointmentClient {
  id: string;
  clientNumber?: string;
  firstName?: string | null;
  lastName?: string | null;
  phoneE164?: string | null;
}

export interface AppointmentEmployee {
  membershipId: string;
  fullName: string;
  role?: string;
}

export interface Appointment {
  id: string;
  salonId: string;
  clientId: string;
  serviceId?: string | null;
  assignedMembershipId?: string | null;
  startsAt: string;
  endsAt?: string | null;
  status: AppointmentStatusValue;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  // Champs ajoutés par la jointure côté API
  client?: AppointmentClient;
  serviceName?: string | null;
  employee?: AppointmentEmployee | null;
}

export interface PassPlan {
  id: string;
  salonId: string;
  name: string;
  description?: string | null;
  sessionLabel: string;
  sessionCount: number;
  validityDays: number;
  priceXaf?: number | null;
  serviceId?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientPass {
  id: string;
  clientId: string;
  salonId: string;
  planId: string;
  planName?: string | null;
  sessionLabel?: string | null;
  totalSessions: number;
  remainingSessions: number;
  expiresAt: string;
  status: "ACTIVE" | "EXHAUSTED" | "EXPIRED" | "CANCELLED";
  purchasedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Visit {
  id: string;
  salonId: string;
  clientId: string;
  serviceId?: string | null;
  visitedAt: string;
  amountXaf?: number | null;
  stampsAwarded: number;
  pointsAwarded: number;
  rewardEarned?: number | null;
  status: "VALIDATED" | "CANCELLED";
  createdAt: string;
}

export interface StatsSummary {
  totalClients: number;
  newClients: number;
  activeClients: number;
  inactiveClients: number;
  visitsMonth: number;
  appointmentsToday: number;
  rewardsUsed: number;
  revenueXaf: number;
}

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}
