import type { RequestHandler } from "express";
import { AppError } from "@fideli/shared";

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
  keyGenerator?: (req: Parameters<RequestHandler>[0]) => string;
}

/**
 * Limitation de débit en mémoire (par processus). Suffisant sur Hostinger mutualisé (processus limités).
 */
export function rateLimit(options: RateLimitOptions): RequestHandler {
  const buckets = new Map<string, Bucket>();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(options.windowMs, 30_000));
  cleanupTimer.unref();

  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
    const suffix = options.keyGenerator ? options.keyGenerator(req) : "";
    const key = `${options.keyPrefix}:${ip}:${suffix}`;

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > options.max) {
      const retryAfterSeconds = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(retryAfterSeconds));
      next(
        new AppError({
          statusCode: 429,
          code: "RATE_LIMITED",
          message: `Trop de requêtes. Réessayez dans ${retryAfterSeconds} secondes.`,
        })
      );
      return;
    }

    next();
  };
}
