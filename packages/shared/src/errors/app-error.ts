export interface AppErrorOptions {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly details?: unknown;
  readonly cause?: unknown;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  public constructor(options: AppErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
  }

  public static badRequest(code: string, message: string, details?: unknown): AppError {
    return new AppError({ statusCode: 400, code, message, details });
  }

  public static unauthorized(code = "UNAUTHORIZED", message = "Authentification requise."): AppError {
    return new AppError({ statusCode: 401, code, message });
  }

  public static forbidden(code = "FORBIDDEN", message = "Accès non autorisé."): AppError {
    return new AppError({ statusCode: 403, code, message });
  }

  public static notFound(code = "NOT_FOUND", message = "Ressource introuvable."): AppError {
    return new AppError({ statusCode: 404, code, message });
  }

  public static conflict(code: string, message: string, details?: unknown): AppError {
    return new AppError({ statusCode: 409, code, message, details });
  }

  public static tooManyRequests(
    code = "RATE_LIMITED",
    message = "Trop de requêtes. Veuillez réessayer dans un instant."
  ): AppError {
    return new AppError({ statusCode: 429, code, message });
  }

  public static internal(code = "INTERNAL_ERROR", message = "Une erreur interne est survenue."): AppError {
    return new AppError({ statusCode: 500, code, message });
  }
}
