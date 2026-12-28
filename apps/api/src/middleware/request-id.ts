import type { RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { logger } from "../utils/logger";

export const requestIdMiddleware: RequestHandler = (req, res, next) => {
  const incoming = req.get("x-request-id");
  const requestId = incoming && incoming.length <= 64 ? incoming : randomUUID();
  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);
  next();
};

export const requestLoggerMiddleware: RequestHandler = (req, res, next) => {
  const started = Date.now();
  res.on("finish", () => {
    // Ne jamais logger le contenu des corps ou tokens
    logger.info("http_request", {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      statusCode: res.statusCode,
      durationMs: Date.now() - started,
    });
  });
  next();
};
