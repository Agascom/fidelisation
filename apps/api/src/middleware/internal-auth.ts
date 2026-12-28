import type { RequestHandler } from "express";
import { AppError } from "@fideli/shared";
import { safeEqual, verifyInternalSignature } from "../utils/crypto";

export function createCronSecretMiddleware(cronSecret: string): RequestHandler {
  return (req, _res, next) => {
    const provided = req.get("x-cron-secret");
    if (!provided || !safeEqual(provided, cronSecret)) {
      next(AppError.unauthorized("INVALID_CRON_SECRET", "Secret cron invalide."));
      return;
    }
    next();
  };
}

/**
 * Authentification HMAC des appels internes API <-> worker WhatsApp.
 * Requiert un body JSON déjà parsé (re-sérialisé de façon canonique pour verification) ou rawBody.
 */
export function createHmacAuthMiddleware(secret: string): RequestHandler {
  return (req, _res, next) => {
    const timestamp = req.get("x-internal-timestamp");
    const signature = req.get("x-internal-signature");
    const rawBody =
      (req as { rawBody?: string }).rawBody ?? (req.body !== undefined ? JSON.stringify(req.body) : "");

    const valid = verifyInternalSignature({
      secret,
      timestamp,
      rawBody,
      signature,
    });

    if (!valid) {
      next(AppError.unauthorized("INVALID_HMAC_SIGNATURE", "Signature HMAC invalide ou expirée."));
      return;
    }
    next();
  };
}
