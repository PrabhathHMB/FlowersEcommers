import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodTypeAny } from "zod";
import { Errors } from "../common/errors";

export interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const errors: Record<string, unknown> = {};

    if (schemas.params) {
      const r = schemas.params.safeParse(req.params);
      if (!r.success) errors.params = r.error.flatten().fieldErrors;
      else req.params = r.data;
    }

    if (schemas.query) {
      const r = schemas.query.safeParse(req.query);
      if (!r.success) errors.query = r.error.flatten().fieldErrors;
      else req.query = r.data;
    }

    if (schemas.body) {
      const r = schemas.body.safeParse(req.body);
      if (!r.success) errors.body = r.error.flatten().fieldErrors;
      else req.body = r.data;
    }

    if (Object.keys(errors).length > 0) {
      return next(Errors.badRequest("Validation failed", "VALIDATION_ERROR", errors));
    }

    next();
  };
}
