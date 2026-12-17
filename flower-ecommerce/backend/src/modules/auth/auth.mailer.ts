import { logger } from "../../common/logger";
import { env } from "../../config/env";

export interface ResetDispatchRecord {
  email: string;
  token: string;
  resetUrl: string;
  expiresAt: Date;
  createdAt: Date;
}

// Development/test sink until real SMTP credentials are supplied.
// Never returned in production HTTP responses.
const recentResetDispatches: ResetDispatchRecord[] = [];

export function dispatchPasswordResetEmail(params: {
  email: string;
  token: string;
  expiresAt: Date;
}) {
  const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(params.token)}`;

  if (env.NODE_ENV !== "production") {
    recentResetDispatches.push({
      email: params.email,
      token: params.token,
      resetUrl,
      expiresAt: params.expiresAt,
      createdAt: new Date(),
    });
    if (recentResetDispatches.length > 50) recentResetDispatches.shift();
  }

  // Log only metadata (never log raw reset tokens in production)
  logger.info(
    {
      email: params.email,
      expiresAt: params.expiresAt.toISOString(),
      ...(env.NODE_ENV === "development" ? { devResetUrl: resetUrl } : {}),
    },
    "password_reset_dispatched_mock",
  );
}

/** Test-only helper for inspecting out-of-band password reset tokens in automated tests. */
export function getLatestDevResetToken(email: string): ResetDispatchRecord | undefined {
  if (env.NODE_ENV === "production") return undefined;
  for (let i = recentResetDispatches.length - 1; i >= 0; i--) {
    if (recentResetDispatches[i].email === email.toLowerCase()) {
      return recentResetDispatches[i];
    }
  }
  return undefined;
}
