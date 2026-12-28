import type { MembershipRole } from "@fideli/shared";

export interface AuthenticatedPrincipal {
  userId: string;
  isSuperAdmin: boolean;
  roleAtSalon?: MembershipRole;
}

declare module "express-serve-static-core" {
  interface Request {
    requestId?: string;
    auth?: AuthenticatedPrincipal;
  }
}
