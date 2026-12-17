import crypto from "node:crypto";
import argon2 from "argon2";
import type { Role } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../database/prisma";
import { Errors } from "../../common/errors";
import { logger } from "../../common/logger";
import { toPublicUser, type PublicUserDto } from "../users/users.mapper";
import { dispatchPasswordResetEmail } from "./auth.mailer";
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from "./auth.schemas";
import { generateOpaqueToken, hashToken, signAccessToken } from "./auth.tokens";

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface AuthSessionResult {
  user: PublicUserDto;
  accessToken: string;
  expiresIn: string;
  rawRefreshToken: string;
}

// Pre-computed dummy Argon2id hash to equalize timing when email does not exist.
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash("DummyTimingEqualizer!2026", { type: argon2.argon2id });
  }
  return dummyHashPromise;
}

async function issueSession(
  userId: string,
  meta: RequestMeta,
  existingFamilyId?: string,
): Promise<{ rawRefreshToken: string; refreshRecordId: string; familyId: string }> {
  const rawRefreshToken = generateOpaqueToken(48);
  const tokenHash = hashToken(rawRefreshToken);
  const familyId = existingFamilyId ?? crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  const created = await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash,
      familyId,
      expiresAt,
      ipAddress: meta.ipAddress?.slice(0, 64),
      userAgent: meta.userAgent?.slice(0, 255),
    },
    select: { id: true },
  });

  return { rawRefreshToken, refreshRecordId: created.id, familyId };
}

export const authService = {
  async register(input: RegisterInput, meta: RequestMeta): Promise<AuthSessionResult> {
    const existing = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existing) {
      throw Errors.conflict("An account with this email already exists", "EMAIL_ALREADY_REGISTERED");
    }

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });

    const user = await prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone ?? null,
        role: "CUSTOMER",
        lastLoginAt: new Date(),
      },
    });

    const { rawRefreshToken } = await issueSession(user.id, meta);
    const { accessToken, expiresIn } = signAccessToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: toPublicUser(user),
      accessToken,
      expiresIn,
      rawRefreshToken,
    };
  },

  async login(
    input: LoginInput,
    meta: RequestMeta,
    requiredRole?: Role,
  ): Promise<AuthSessionResult> {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (!user || user.deletedAt !== null) {
      await argon2.verify(await getDummyHash(), input.password).catch(() => false);
      throw Errors.unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
    }

    const valid = await argon2.verify(user.passwordHash, input.password).catch(() => false);
    if (!valid) {
      throw Errors.unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
    }

    if (!user.isActive) {
      throw Errors.forbidden("Account is deactivated. Please contact support.", "ACCOUNT_INACTIVE");
    }

    if (requiredRole && user.role !== requiredRole) {
      throw Errors.forbidden("You do not have permission to sign in here", "FORBIDDEN");
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    if (updated.role === "ADMIN") {
      await prisma.auditLog.create({
        data: {
          actorId: updated.id,
          action: "admin.login",
          entityType: "User",
          entityId: updated.id,
          ipAddress: meta.ipAddress?.slice(0, 64),
          userAgent: meta.userAgent?.slice(0, 255),
        },
      });
    }

    const { rawRefreshToken } = await issueSession(updated.id, meta);
    const { accessToken, expiresIn } = signAccessToken({
      id: updated.id,
      email: updated.email,
      role: updated.role,
    });

    return {
      user: toPublicUser(updated),
      accessToken,
      expiresIn,
      rawRefreshToken,
    };
  },

  async refresh(rawRefreshToken: string | undefined, meta: RequestMeta): Promise<AuthSessionResult> {
    if (!rawRefreshToken) {
      throw Errors.unauthorized("Missing refresh token", "MISSING_REFRESH_TOKEN");
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored) {
      throw Errors.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }

    // Reuse detection: token was already rotated/revoked -> revoke entire token family!
    if (stored.revokedAt !== null) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      logger.warn(
        { userId: stored.userId, familyId: stored.familyId, tokenId: stored.id },
        "refresh_token_reuse_detected_family_revoked",
      );
      throw Errors.unauthorized(
        "Refresh token reuse detected; session revoked for security",
        "REFRESH_TOKEN_REUSED",
      );
    }

    if (stored.expiresAt.getTime() <= Date.now()) {
      await prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      });
      throw Errors.unauthorized("Refresh token expired", "REFRESH_TOKEN_EXPIRED");
    }

    if (!stored.user || stored.user.deletedAt !== null) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw Errors.unauthorized("Account not found", "ACCOUNT_INACTIVE");
    }

    if (!stored.user.isActive) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw Errors.forbidden("Account is deactivated", "ACCOUNT_INACTIVE");
    }

    // Atomic rotation inside a transaction; conditional revoke guards concurrent reuse races.
    const nextRawToken = generateOpaqueToken(48);
    const nextTokenHash = hashToken(nextRawToken);
    const nextExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      const replacement = await tx.refreshToken.create({
        data: {
          userId: stored.userId,
          tokenHash: nextTokenHash,
          familyId: stored.familyId,
          expiresAt: nextExpiresAt,
          ipAddress: meta.ipAddress?.slice(0, 64),
          userAgent: meta.userAgent?.slice(0, 255),
        },
        select: { id: true },
      });

      const updated = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedById: replacement.id },
      });

      if (updated.count !== 1) {
        await tx.refreshToken.updateMany({
          where: { familyId: stored.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        throw Errors.unauthorized(
          "Refresh token reuse detected; session revoked for security",
          "REFRESH_TOKEN_REUSED",
        );
      }
    });

    const { accessToken, expiresIn } = signAccessToken({
      id: stored.user.id,
      email: stored.user.email,
      role: stored.user.role,
    });

    return {
      user: toPublicUser(stored.user),
      accessToken,
      expiresIn,
      rawRefreshToken: nextRawToken,
    };
  },

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = hashToken(rawRefreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { familyId: true },
    });
    if (stored) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  },

  async forgotPassword(input: ForgotPasswordInput): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, email: true, isActive: true, deletedAt: true },
    });

    // Always return without error to prevent account enumeration.
    if (!user || !user.isActive || user.deletedAt !== null) {
      return;
    }

    const rawToken = generateOpaqueToken(36);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

    await prisma.$transaction([
      prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      }),
    ]);

    dispatchPasswordResetEmail({
      email: user.email,
      token: rawToken,
      expiresAt,
    });
  },

  async resetPassword(input: ResetPasswordInput): Promise<void> {
    const tokenHash = hashToken(input.token);
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.usedAt !== null || record.expiresAt.getTime() <= Date.now()) {
      throw Errors.badRequest("Invalid or expired password reset token", "INVALID_RESET_TOKEN");
    }

    if (!record.user || record.user.deletedAt !== null || !record.user.isActive) {
      throw Errors.forbidden("Account is unavailable", "ACCOUNT_INACTIVE");
    }

    const passwordHash = await argon2.hash(input.newPassword, { type: argon2.argon2id });

    await prisma.$transaction(async (tx) => {
      const marked = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (marked.count !== 1) {
        throw Errors.badRequest("Invalid or expired password reset token", "INVALID_RESET_TOKEN");
      }

      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      });

      // Revoke all existing refresh sessions on password reset.
      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  },

  async changePassword(
    userId: string,
    input: ChangePasswordInput,
    currentRawRefreshToken?: string,
  ): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.deletedAt !== null) {
      throw Errors.notFound("User not found");
    }
    if (!user.isActive) {
      throw Errors.forbidden("Account is deactivated", "ACCOUNT_INACTIVE");
    }

    const valid = await argon2.verify(user.passwordHash, input.currentPassword).catch(() => false);
    if (!valid) {
      throw Errors.unauthorized("Current password is incorrect", "INVALID_CURRENT_PASSWORD");
    }

    const passwordHash = await argon2.hash(input.newPassword, { type: argon2.argon2id });

    // Keep the caller's active family alive if present; revoke all other sessions.
    let keepFamilyId: string | undefined;
    if (currentRawRefreshToken) {
      const current = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashToken(currentRawRefreshToken) },
        select: { familyId: true, userId: true, revokedAt: true },
      });
      if (current && current.userId === userId && current.revokedAt === null) {
        keepFamilyId = current.familyId;
      }
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      }),
      prisma.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(keepFamilyId ? { familyId: { not: keepFamilyId } } : {}),
        },
        data: { revokedAt: new Date() },
      }),
    ]);
  },
};
