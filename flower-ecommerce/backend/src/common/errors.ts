export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const Errors = {
  badRequest: (message = "Bad request", code = "BAD_REQUEST", details?: unknown) =>
    new AppError(400, code, message, details),
  unauthorized: (message = "Authentication required", code = "UNAUTHORIZED") =>
    new AppError(401, code, message),
  forbidden: (message = "You do not have permission to perform this action", code = "FORBIDDEN") =>
    new AppError(403, code, message),
  notFound: (message = "Resource not found", code = "NOT_FOUND") => new AppError(404, code, message),
  conflict: (message = "Conflict", code = "CONFLICT") => new AppError(409, code, message),
  tooMany: (message = "Too many requests, please try again later", code = "RATE_LIMITED") =>
    new AppError(429, code, message),
};
