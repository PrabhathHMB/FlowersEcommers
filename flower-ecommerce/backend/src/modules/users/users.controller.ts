import type { Request, Response } from "express";
import { sendSuccess } from "../../common/response";
import { authService } from "../auth/auth.service";
import { REFRESH_COOKIE_NAME } from "../auth/auth.tokens";
import { usersService } from "./users.service";

export const usersController = {
  async getMe(req: Request, res: Response) {
    const user = await usersService.getMe(req.user!.id);
    return sendSuccess(res, { user });
  },

  async updateProfile(req: Request, res: Response) {
    const user = await usersService.updateProfile(req.user!.id, req.body);
    return sendSuccess(res, { user });
  },

  async getCustomerDetails(req: Request, res: Response) {
    const details = await usersService.getCustomerDetails(req.user!.id);
    return sendSuccess(res, details);
  },

  async updateAccount(req: Request, res: Response) {
    const user = await usersService.updateAccount(req.user!.id, req.body);
    return sendSuccess(res, { user });
  },

  async changePassword(req: Request, res: Response) {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await authService.changePassword(req.user!.id, req.body, rawRefreshToken);
    return sendSuccess(res, { message: "Password changed successfully" });
  },

  async getCustomerByIdForAdmin(req: Request, res: Response) {
    const user = await usersService.getUserByIdForAdmin(req.params.id as string);
    return sendSuccess(res, { user });
  },
};
