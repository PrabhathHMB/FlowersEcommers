import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../common/errors";
import { logger } from "../common/logger";
import { sendError } from "../common/response";

export function notFoundHandler(req: Request, res: Response) {
  return sendError(res, 404, "ROUTE_NOT_FOUND", `Route ${req.method} ${req.originalUrl} not found`);
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return sendError(res, err.status, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    return sendError(res, 400, "VALIDATION_ERROR", "Validation failed", err.flatten().fieldErrors);
  }

  if (err instanceof SyntaxError && "body" in err) {
    return sendError(res, 400, "INVALID_JSON", "Malformed JSON request body");
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return sendError(res, 409, "CONFLICT", "A record with this unique value already exists");
    }
    if (err.code === "P2025") {
      return sendError(res, 404, "NOT_FOUND", "Requested record was not found");
    }
  }

  logger.error({ err, requestId: req.id, path: req.originalUrl, method: req.method }, "unhandled_error");
  return sendError(res, 500, "INTERNAL_ERROR", "An unexpected error occurred");
}
