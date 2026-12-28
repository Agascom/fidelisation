import jwt from "jsonwebtoken";
import { randomOpaqueToken, sha256 } from "../utils/crypto";

export interface AccessTokenInput {
  userId: string;
  isSuperAdmin: boolean;
}

export function signAccessToken(input: AccessTokenInput, secret: string, ttlSeconds: number): string {
  return jwt.sign(
    {
      sub: input.userId,
      isSuperAdmin: input.isSuperAdmin,
      type: "access",
    },
    secret,
    {
      algorithm: "HS256",
      expiresIn: ttlSeconds,
      issuer: "fideli-salon-api",
      audience: "fideli-salon-client",
    }
  );
}

export function verifyAccessTokenJwt(token: string, secret: string): { sub: string; isSuperAdmin: boolean } {
  const decoded = jwt.verify(token, secret, {
    algorithms: ["HS256"],
    issuer: "fideli-salon-api",
    audience: "fideli-salon-client",
  });
  if (typeof decoded !== "object" || decoded === null || decoded.type !== "access") {
    throw new Error("Invalid access token claims");
  }
  const sub = (decoded as { sub?: unknown }).sub;
  if (typeof sub !== "string") {
    throw new Error("Invalid access token subject");
  }
  return { sub, isSuperAdmin: (decoded as { isSuperAdmin?: unknown }).isSuperAdmin === true };
}

export function generateRefreshToken(): { token: string; tokenHash: string } {
  const token = randomOpaqueToken(48);
  return { token, tokenHash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return sha256(token);
}

export function computeRefreshExpiry(refreshTokenTtlDays: number): Date {
  return new Date(Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000);
}
