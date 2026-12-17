import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth";
import { adminCategoriesRouter } from "../categories/categories.routes";
import { adminProductsRouter } from "../products/products.routes";
import {
  adminImagesRootRouter,
  adminProductImagesRouter,
} from "../product-images/product-images.routes";
import { adminInventoryRouter } from "../inventory/inventory.routes";

export const adminRouter = Router();

// Every route under /api/v1/admin strictly requires valid JWT + ADMIN role
adminRouter.use(authenticate, authorize("ADMIN"));

adminRouter.use("/categories", adminCategoriesRouter);
adminRouter.use("/products/:productId/images", adminProductImagesRouter);
adminRouter.use("/products", adminProductsRouter);
adminRouter.use("/images", adminImagesRootRouter);
adminRouter.use("/inventory", adminInventoryRouter);
