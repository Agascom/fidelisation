import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "@fideli/shared";
import { logger } from "../utils/logger";

interface PgLikeError {
  code?: string;
  constraint?: string;
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: "ROUTE_NOT_FOUND",
      message: "Cette route n'existe pas.",
      requestId: req.requestId,
    },
  });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (res.headersSent) {
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
        requestId: req.requestId,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Données de requête invalides.",
        details: err.issues.map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message,
        })),
        requestId: req.requestId,
      },
    });
    return;
  }

  if (err && typeof err === "object") {
    const pgErr = err as PgLikeError;
    if (pgErr.code === "23505") {
      res.status(409).json({
        error: {
          code: "DUPLICATE_RESOURCE",
          message: "Une ressource avec ces informations existe déjà (doublon refusé).",
          requestId: req.requestId,
        },
      });
      return;
    }
    if (pgErr.code === "23503" || pgErr.code === "23514") {
      res.status(400).json({
        error: {
          code: "CONSTRAINT_VIOLATION",
          message: "La requête viole une contrainte métier ou d'intégrité.",
          requestId: req.requestId,
        },
      });
      return;
    }
    if ((err as { type?: string }).type === "entity.parse.failed") {
      res.status(400).json({
        error: {
          code: "INVALID_JSON",
          message: "Le corps JSON de la requête est invalide.",
          requestId: req.requestId,
        },
      });
      return;
    }
  }

  logger.error("Unhandled error", {
    requestId: req.requestId,
    error: err instanceof Error ? { name: err.name, message: err.message } : String(err),
  });

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Une erreur interne est survenue.",
      requestId: req.requestId,
    },
  });
};
