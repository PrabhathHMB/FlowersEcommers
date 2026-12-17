import { Router } from "express";
import { asyncHandler } from "../../common/async-handler";
import { validate } from "../../middleware/validate";
import { inventoryController } from "./inventory.controller";
import {
  adjustStockSchema,
  listInventoryQuerySchema,
  listMovementsQuerySchema,
  setStockSchema,
  variantIdParamSchema,
} from "./inventory.schemas";

export const adminInventoryRouter = Router();

adminInventoryRouter.get(
  "/",
  validate({ query: listInventoryQuerySchema }),
  asyncHandler(inventoryController.list),
);

adminInventoryRouter.get(
  "/low-stock",
  asyncHandler(inventoryController.lowStockAlerts),
);

adminInventoryRouter.get(
  "/movements",
  validate({ query: listMovementsQuerySchema }),
  asyncHandler(inventoryController.listMovements),
);

adminInventoryRouter.get(
  "/:variantId",
  validate({ params: variantIdParamSchema }),
  asyncHandler(inventoryController.getByVariantId),
);

adminInventoryRouter.get(
  "/:variantId/movements",
  validate({ params: variantIdParamSchema, query: listMovementsQuerySchema }),
  asyncHandler(inventoryController.listVariantMovements),
);

adminInventoryRouter.put(
  "/:variantId",
  validate({ params: variantIdParamSchema, body: setStockSchema }),
  asyncHandler(inventoryController.setStock),
);

adminInventoryRouter.post(
  "/:variantId/adjust",
  validate({ params: variantIdParamSchema, body: adjustStockSchema }),
  asyncHandler(inventoryController.adjustStock),
);
