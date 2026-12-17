import type { Request, Response } from "express";
import { sendSuccess } from "../../common/response";
import { authService } from "./auth.service";
import {
  clearRefreshTokenCookie,
  REFRESH_COOKIE_NAME,
  setRefreshTokenCookie,
} from "./auth.tokens";

function metaFrom(req: Request) {
  return {
    ipAddress: req.ip,
    userAgent: req.header("user-agent") ?? undefined,
  };
}

export const authController = {
  async register(req: Request, res: Response) {
    const result = await authService.register(req.body, metaFrom(req));
    setRefreshTokenCookie(res, result.rawRefreshToken);
    return sendSuccess(
      res,
      {
        user: result.user,
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
      },
      201,
    );
  },

  async login(req: Request, res: Response) {
    const result = await authService.login(req.body, metaFrom(req));
    setRefreshTokenCookie(res, result.rawRefreshToken);
    return sendSuccess(res, {
      user: result.user,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
    });
  },

  async adminLogin(req: Request, res: Response) {
    const result = await authService.login(req.body, metaFrom(req), "ADMIN");
    setRefreshTokenCookie(res, result.rawRefreshToken);
    return sendSuccess(res, {
      user: result.user,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
    });
  },

  async refresh(req: Request, res: Response) {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    try {
      const result = await authService.refresh(rawRefreshToken, metaFrom(req));
      setRefreshTokenCookie(res, result.rawRefreshToken);
      return sendSuccess(res, {
        user: result.user,
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
      });
    } catch (err) {
      clearRefreshTokenCookie(res);
      throw err;
    }
  },

  async logout(req: Request, res: Response) {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await authService.logout(rawRefreshToken);
    clearRefreshTokenCookie(res);
    return sendSuccess(res, { message: "Logged out successfully" });
  },

  async forgotPassword(req: Request, res: Response) {
    await authService.forgotPassword(req.body);
    return sendSuccess(res, {
      message: "If an account with that email exists, password reset instructions have been sent.",
    });
  },

  async resetPassword(req: Request, res: Response) {
    await authService.resetPassword(req.body);
    clearRefreshTokenCookie(res);
    return sendSuccess(res, { message: "Password has been reset successfully" });
  },

  async changePassword(req: Request, res: Response) {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await authService.changePassword(req.user!.id, req.body, rawRefreshToken);
    return sendSuccess(res, { message: "Password changed successfully" });
  },
};
