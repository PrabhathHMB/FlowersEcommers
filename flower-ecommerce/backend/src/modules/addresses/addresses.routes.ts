import { Router } from "express";
import { asyncHandler } from "../../common/async-handler";
import { uuidParam } from "../../common/schemas";
import { authenticate } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { addressesController } from "./addresses.controller";
import {
  createAddressSchema,
  listAddressesQuerySchema,
  updateAddressSchema,
} from "./addresses.schemas";

export const addressesRouter = Router();

addressesRouter.use(authenticate);

addressesRouter.get(
  "/",
  validate({ query: listAddressesQuerySchema }),
  asyncHandler(addressesController.list),
);

addressesRouter.post(
  "/",
  validate({ body: createAddressSchema }),
  asyncHandler(addressesController.create),
);

addressesRouter.get(
  "/:id",
  validate({ params: uuidParam }),
  asyncHandler(addressesController.getById),
);

addressesRouter.patch(
  "/:id",
  validate({ params: uuidParam, body: updateAddressSchema }),
  asyncHandler(addressesController.update),
);

addressesRouter.patch(
  "/:id/default",
  validate({ params: uuidParam }),
  asyncHandler(addressesController.setDefault),
);

addressesRouter.delete(
  "/:id",
  validate({ params: uuidParam }),
  asyncHandler(addressesController.remove),
);
