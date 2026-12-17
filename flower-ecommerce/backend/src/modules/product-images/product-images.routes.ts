import { Router } from "express";
import { asyncHandler } from "../../common/async-handler";
import { singleImageUpload } from "../../middleware/upload";
import { validate } from "../../middleware/validate";
import { productIdParamSchema } from "../products/products.schemas";
import { productImagesController } from "./product-images.controller";
import {
  productImageParamsSchema,
  registerProductImageSchema,
  reorderProductImagesSchema,
  signImageUploadSchema,
  updateProductImageSchema,
} from "./product-images.schemas";

export const adminImagesRootRouter = Router();

adminImagesRootRouter.get("/status", asyncHandler(productImagesController.status));

adminImagesRootRouter.post(
  "/sign",
  validate({ body: signImageUploadSchema }),
  asyncHandler(productImagesController.signUpload),
);

export const adminProductImagesRouter = Router({ mergeParams: true });

adminProductImagesRouter.get(
  "/",
  validate({ params: productIdParamSchema }),
  asyncHandler(productImagesController.listByProduct),
);

adminProductImagesRouter.post(
  "/upload",
  validate({ params: productIdParamSchema }),
  singleImageUpload("image"),
  asyncHandler(productImagesController.upload),
);

adminProductImagesRouter.post(
  "/",
  validate({ params: productIdParamSchema, body: registerProductImageSchema }),
  asyncHandler(productImagesController.register),
);

adminProductImagesRouter.patch(
  "/reorder",
  validate({ params: productIdParamSchema, body: reorderProductImagesSchema }),
  asyncHandler(productImagesController.reorder),
);

adminProductImagesRouter.patch(
  "/:imageId",
  validate({ params: productImageParamsSchema, body: updateProductImageSchema }),
  asyncHandler(productImagesController.updateMetadata),
);

adminProductImagesRouter.patch(
  "/:imageId/primary",
  validate({ params: productImageParamsSchema }),
  asyncHandler(productImagesController.setPrimary),
);

adminProductImagesRouter.delete(
  "/:imageId",
  validate({ params: productImageParamsSchema }),
  asyncHandler(productImagesController.remove),
);
