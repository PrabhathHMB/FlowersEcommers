import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../config/env";
import { prisma } from "../database/prisma";
import { Errors } from "../common/errors";

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  email: string;
  type: "access";
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.header("authorization");
    if (!header || !header.startsWith("Bearer ")) {
      return next(Errors.unauthorized("Missing or invalid authorization header", "UNAUTHORIZED"));
    }

    const token = header.slice(7).trim();
    if (!token) {
      return next(Errors.unauthorized("Missing access token", "UNAUTHORIZED"));
    }

    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
        algorithms: ["HS256"],
      }) as AccessTokenPayload;
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        return next(Errors.unauthorized("Access token expired", "TOKEN_EXPIRED"));
      }
      return next(Errors.unauthorized("Invalid access token", "INVALID_TOKEN"));
    }

    if (!decoded || decoded.type !== "access" || !decoded.sub) {
      return next(Errors.unauthorized("Invalid access token payload", "INVALID_TOKEN"));
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, email: true, role: true, isActive: true, deletedAt: true },
    });

    if (!user || user.deletedAt !== null) {
      return next(Errors.unauthorized("Account not found", "ACCOUNT_INACTIVE"));
    }

    if (!user.isActive) {
      return next(Errors.forbidden("Account is deactivated", "ACCOUNT_INACTIVE"));
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(...roles: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(Errors.unauthorized("Authentication required", "UNAUTHORIZED"));
    }
    if (roles.length > 0 && !roles.includes(req.user.role)) {
      return next(Errors.forbidden("Insufficient role privileges", "FORBIDDEN"));
    }
    next();
  };
}
