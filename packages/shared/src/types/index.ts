import type { MembershipRole, MembershipStatus } from "../constants";

export interface AuthMembershipDto {
  membershipId: string;
  salonId: string;
  salonName: string;
  salonStatus: string;
  role: MembershipRole;
  status: MembershipStatus;
}

export interface AuthUserDto {
  id: string;
  fullName: string;
  email: string;
  phoneE164: string | null;
  isSuperAdmin: boolean;
  status: string;
  memberships: AuthMembershipDto[];
}

export interface AuthTokensDto {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
  refreshExpiresAt: string;
}

export interface SalonContext {
  salonId: string;
  role: MembershipRole | "SUPER_ADMIN";
  membershipId: string | null;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}
