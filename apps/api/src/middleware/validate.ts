import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "@fideli/shared";

function validationErrorMessage(issues: { path: PropertyKey[]; message: string }[]): string {
  const first = issues[0];
  if (!first) return "Données invalides.";
  const field = first.path.length > 0 ? `${first.path.map(String).join(".")} : ` : "";
  return `${field}${first.message}`;
}

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(
        AppError.badRequest(
          "VALIDATION_ERROR",
          validationErrorMessage(result.error.issues),
          result.error.issues.map((issue) => ({
            path: issue.path.map(String).join("."),
            message: issue.message,
          }))
        )
      );
      return;
    }
    res.locals.validatedBody = result.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(
        AppError.badRequest(
          "VALIDATION_ERROR",
          validationErrorMessage(result.error.issues),
          result.error.issues.map((issue) => ({
            path: issue.path.map(String).join("."),
            message: issue.message,
          }))
        )
      );
      return;
    }
    // Express 5 : req.query est un getter non réinscriptible, on stocke dans res.locals
    res.locals.validatedQuery = result.data;
    next();
  };
}

export function validateParams<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(
        AppError.badRequest(
          "VALIDATION_ERROR",
          validationErrorMessage(result.error.issues),
          result.error.issues.map((issue) => ({
            path: issue.path.map(String).join("."),
            message: issue.message,
          }))
        )
      );
      return;
    }
    res.locals.validatedParams = result.data;
    next();
  };
}
