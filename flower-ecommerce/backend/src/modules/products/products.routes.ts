import { Router } from "express";
import { asyncHandler } from "../../common/async-handler";
import { uuidParam } from "../../common/schemas";
import { validate } from "../../middleware/validate";
import { productsController } from "./products.controller";
import {
  adminListProductsQuerySchema,
  createProductSchema,
  createVariantNestedSchema,
  featuredProductsQuerySchema,
  productIdParamSchema,
  productSlugParamSchema,
  publicListProductsQuerySchema,
  updateProductFeaturedSchema,
  updateProductSchema,
  updateProductStatusSchema,
  updateVariantSchema,
  variantParamsSchema,
} from "./products.schemas";

export const publicProductsRouter = Router();

// Note: /featured MUST be registered before /:slug
publicProductsRouter.get(
  "/featured",
  validate({ query: featuredProductsQuerySchema }),
  asyncHandler(productsController.listFeaturedPublic),
);

publicProductsRouter.get(
  "/",
  validate({ query: publicListProductsQuerySchema }),
  asyncHandler(productsController.listPublic),
);

publicProductsRouter.get(
  "/:slug",
  validate({ params: productSlugParamSchema }),
  asyncHandler(productsController.getPublicBySlug),
);

export const adminProductsRouter = Router();

adminProductsRouter.get(
  "/",
  validate({ query: adminListProductsQuerySchema }),
  asyncHandler(productsController.listAdmin),
);

adminProductsRouter.post(
  "/",
  validate({ body: createProductSchema }),
  asyncHandler(productsController.create),
);

adminProductsRouter.get(
  "/:id",
  validate({ params: uuidParam }),
  asyncHandler(productsController.getAdminById),
);

adminProductsRouter.patch(
  "/:id",
  validate({ params: uuidParam, body: updateProductSchema }),
  asyncHandler(productsController.update),
);

adminProductsRouter.patch(
  "/:id/status",
  validate({ params: uuidParam, body: updateProductStatusSchema }),
  asyncHandler(productsController.updateStatus),
);

adminProductsRouter.patch(
  "/:id/featured",
  validate({ params: uuidParam, body: updateProductFeaturedSchema }),
  asyncHandler(productsController.updateFeatured),
);

adminProductsRouter.delete(
  "/:id",
  validate({ params: uuidParam }),
  asyncHandler(productsController.remove),
);

// Variant sub-routes
adminProductsRouter.post(
  "/:productId/variants",
  validate({ params: productIdParamSchema, body: createVariantNestedSchema }),
  asyncHandler(productsController.addVariant),
);

adminProductsRouter.patch(
  "/:productId/variants/:variantId",
  validate({ params: variantParamsSchema, body: updateVariantSchema }),
  asyncHandler(productsController.updateVariant),
);

adminProductsRouter.delete(
  "/:productId/variants/:variantId",
  validate({ params: variantParamsSchema }),
  asyncHandler(productsController.removeVariant),
);
