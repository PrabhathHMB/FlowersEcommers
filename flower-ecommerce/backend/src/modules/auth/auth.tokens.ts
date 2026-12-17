import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import type { CookieOptions, Response } from "express";
import type { Role } from "@prisma/client";
import { env } from "../../config/env";
import type { AccessTokenPayload } from "../../middleware/auth";

export const REFRESH_COOKIE_NAME = "bb_refresh_token";
export const REFRESH_COOKIE_PATH = "/api/v1/auth";

export function hashToken(rawToken: string): string {
  return crypto
    .createHmac("sha256", env.JWT_REFRESH_SECRET)
    .update(rawToken)
    .digest("hex");
}

export function generateOpaqueToken(bytes = 48): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function signAccessToken(payload: { id: string; email: string; role: Role }): {
  accessToken: string;
  expiresIn: string;
} {
  const tokenPayload: AccessTokenPayload = {
    sub: payload.id,
    email: payload.email,
    role: payload.role,
    type: "access",
  };
  const accessToken = jwt.sign(tokenPayload, env.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions["expiresIn"],
  });
  return { accessToken, expiresIn: env.JWT_ACCESS_TTL };
}

export function buildRefreshCookieOptions(maxAgeMs: number): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
    maxAge: maxAgeMs,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

export function setRefreshTokenCookie(res: Response, rawToken: string) {
  const maxAgeMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
  res.cookie(REFRESH_COOKIE_NAME, rawToken, buildRefreshCookieOptions(maxAgeMs));
}

export function clearRefreshTokenCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}
