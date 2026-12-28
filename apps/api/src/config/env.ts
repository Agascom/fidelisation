import { z } from "zod";
import { DEFAULT_BRAND_NAME } from "@fideli/shared";

const booleanFromString = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  return value.toLowerCase() === "true" || value === "1";
}, z.boolean());

const secretSchema = z.string().min(32, { error: "Le secret doit contenir au moins 32 caractères." });

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    BRAND_NAME: z.string().trim().min(2).max(80).default(DEFAULT_BRAND_NAME),
    DATABASE_URL: z.string({ error: "DATABASE_URL est requise." }).min(10),
    DIRECT_URL: z.string().optional(),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(5).default(5),
    DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(2000).max(60000).default(20000),
    DB_WAKE_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(5).default(3),
    JWT_ACCESS_SECRET: secretSchema,
    JWT_REFRESH_SECRET: secretSchema,
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    CORS_ORIGINS: z.string().default("http://localhost:5173"),
    CRON_SECRET: secretSchema,
    INTERNAL_HMAC_SECRET: secretSchema,
    PUBLIC_API_URL: z.url().default("http://localhost:3000"),
    PUBLIC_WEB_URL: z.url().default("http://localhost:5173"),
    DB_SSL_REJECT_UNAUTHORIZED: booleanFromString.default(false),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === "production") {
      const origins = value.CORS_ORIGINS.split(",").map((origin) => origin.trim());
      if (origins.includes("*")) {
        ctx.addIssue({
          code: "custom",
          path: ["CORS_ORIGINS"],
          message: "CORS_ORIGINS ne doit pas contenir '*' en production.",
        });
      }
      if (value.JWT_ACCESS_SECRET === value.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: "custom",
          path: ["JWT_REFRESH_SECRET"],
          message: "JWT_ACCESS_SECRET et JWT_REFRESH_SECRET doivent être différents en production.",
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    throw new Error(`Configuration d'environnement invalide : ${JSON.stringify(details)}`);
  }
  return result.data;
}

export function getCorsOrigins(env: AppEnv): string[] {
  return env.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}
