import { Router } from "express";
import { asyncHandler } from "../../common/async-handler";
import { uuidParam } from "../../common/schemas";
import { authenticate, authorize } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { changePasswordSchema } from "../auth/auth.schemas";
import { usersController } from "./users.controller";
import { updateAccountSchema, updateProfileSchema } from "./users.schemas";

export const usersRouter = Router();

usersRouter.use(authenticate);

usersRouter.get("/me", asyncHandler(usersController.getMe));

usersRouter.patch(
  "/me/profile",
  validate({ body: updateProfileSchema }),
  asyncHandler(usersController.updateProfile),
);

usersRouter.get("/me/details", asyncHandler(usersController.getCustomerDetails));

usersRouter.patch(
  "/me/account",
  validate({ body: updateAccountSchema }),
  asyncHandler(usersController.updateAccount),
);

usersRouter.post(
  "/me/password",
  validate({ body: changePasswordSchema }),
  asyncHandler(usersController.changePassword),
);

// Admin-only endpoint (verifies RBAC enforcement against unauthorized customer access)
usersRouter.get(
  "/:id",
  authorize("ADMIN"),
  validate({ params: uuidParam }),
  asyncHandler(usersController.getCustomerByIdForAdmin),
);
