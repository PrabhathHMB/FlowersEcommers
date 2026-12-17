// Configure test environment before importing app/env
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_ENABLED = "false";

import crypto from "node:crypto";
import argon2 from "argon2";
import request from "supertest";
import { prisma } from "../src/database/prisma";
import { createApp } from "../src/app";
import { REFRESH_COOKIE_NAME } from "../src/modules/auth/auth.tokens";

export const app = createApp();

export function uniqueEmail(prefix = "test"): string {
  return `${prefix}.${crypto.randomUUID().slice(0, 12)}@test-suite.bloomandbliss.local`;
}

export function extractRefreshCookie(setCookieHeader: string | string[] | undefined): string | null {
  if (!setCookieHeader) return null;
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const raw of cookies) {
    if (raw.startsWith(`${REFRESH_COOKIE_NAME}=`)) {
      return raw.split(";")[0]; // "bb_refresh_token=..."
    }
  }
  return null;
}

export function extractCookieValue(cookiePair: string | null): string {
  if (!cookiePair) return "";
  const eq = cookiePair.indexOf("=");
  return eq >= 0 ? decodeURIComponent(cookiePair.slice(eq + 1)) : "";
}

export async function createTestAdmin(password = "AdminPass123!") {
  const email = uniqueEmail("admin");
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: "Test",
      lastName: "Admin",
      role: "ADMIN",
      isActive: true,
      emailVerifiedAt: new Date(),
    },
  });
  return { user, email, password };
}

export async function registerTestCustomer(overrides?: {
  email?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
}) {
  const email = overrides?.email ?? uniqueEmail("cust");
  const password = overrides?.password ?? "ValidPass123";
  const res = await request(app)
    .post("/api/v1/auth/register")
    .send({
      email,
      password,
      firstName: overrides?.firstName ?? "Nimali",
      lastName: overrides?.lastName ?? "Perera",
      phone: overrides?.phone ?? "0771234567",
    });

  return {
    res,
    email,
    password,
    accessToken: res.body?.data?.accessToken as string,
    user: res.body?.data?.user,
    refreshCookie: extractRefreshCookie(res.headers["set-cookie"]),
  };
}

export async function cleanupTestUsers() {
  await prisma.auditLog.deleteMany({
    where: { actor: { email: { endsWith: "@test-suite.bloomandbliss.local" } } },
  });
  await prisma.user.deleteMany({
    where: { email: { endsWith: "@test-suite.bloomandbliss.local" } },
  });
}
