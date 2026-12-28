export const DEFAULT_BRAND_NAME = "FideliSalon";
export const DEFAULT_TIMEZONE = "Africa/Libreville";

export const MEMBERSHIP_ROLES = ["MANAGER", "EMPLOYEE"] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export const SUPER_ADMIN_ROLE = "SUPER_ADMIN" as const;

export const MEMBERSHIP_STATUSES = ["ACTIVE", "SUSPENDED", "REVOKED"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const USER_STATUSES = ["ACTIVE", "SUSPENDED", "DELETED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const SALON_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type SalonStatus = (typeof SALON_STATUSES)[number];

export const CLIENT_STATUSES = ["ACTIVE", "ARCHIVED", "ANONYMIZED"] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const LOYALTY_PROGRAM_TYPES = ["STAMPS", "POINTS"] as const;
export type LoyaltyProgramType = (typeof LOYALTY_PROGRAM_TYPES)[number];

export const BENEFIT_TYPES = ["PERCENT", "AMOUNT", "FREE_SERVICE"] as const;
export type BenefitType = (typeof BENEFIT_TYPES)[number];
