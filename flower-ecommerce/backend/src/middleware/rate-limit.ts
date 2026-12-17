import rateLimit from "express-rate-limit";
import type { RequestHandler } from "express";
import { env } from "../config/env";
import { sendError } from "../common/response";

const shouldSkipRateLimit = () =>
  process.env.FORCE_RATE_LIMIT !== "true" &&
  (!env.RATE_LIMIT_ENABLED || process.env.NODE_ENV === "test");

export const globalRateLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.RATE_LIMIT_GLOBAL_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  handler: (_req, res) =>
    sendError(res, 429, "RATE_LIMITED", "Too many requests, please try again later"),
});

export const authRateLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.RATE_LIMIT_AUTH_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  handler: (_req, res) =>
    sendError(
      res,
      429,
      "RATE_LIMITED",
      "Too many authentication attempts, please try again later",
    ),
});
