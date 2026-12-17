import { Router } from "express";
import { asyncHandler } from "../../common/async-handler";
import { uuidParam } from "../../common/schemas";
import { singleImageUpload } from "../../middleware/upload";
import { validate } from "../../middleware/validate";
import { categoriesController } from "./categories.controller";
import {
  adminListCategoriesQuerySchema,
  categorySlugParamSchema,
  createCategorySchema,
  deleteCategoryQuerySchema,
  reorderCategoriesSchema,
  updateCategorySchema,
} from "./categories.schemas";

export const publicCategoriesRouter = Router();

publicCategoriesRouter.get("/", asyncHandler(categoriesController.listPublic));
publicCategoriesRouter.get(
  "/:slug",
  validate({ params: categorySlugParamSchema }),
  asyncHandler(categoriesController.getPublicBySlug),
);

export const adminCategoriesRouter = Router();

adminCategoriesRouter.get(
  "/",
  validate({ query: adminListCategoriesQuerySchema }),
  asyncHandler(categoriesController.listAdmin),
);

adminCategoriesRouter.patch(
  "/reorder",
  validate({ body: reorderCategoriesSchema }),
  asyncHandler(categoriesController.reorder),
);

adminCategoriesRouter.post(
  "/",
  validate({ body: createCategorySchema }),
  asyncHandler(categoriesController.create),
);

adminCategoriesRouter.get(
  "/:id",
  validate({ params: uuidParam }),
  asyncHandler(categoriesController.getAdminById),
);

adminCategoriesRouter.patch(
  "/:id",
  validate({ params: uuidParam, body: updateCategorySchema }),
  asyncHandler(categoriesController.update),
);

adminCategoriesRouter.post(
  "/:id/image",
  validate({ params: uuidParam }),
  singleImageUpload("image"),
  asyncHandler(categoriesController.uploadImage),
);

adminCategoriesRouter.delete(
  "/:id",
  validate({ params: uuidParam, query: deleteCategoryQuerySchema }),
  asyncHandler(categoriesController.remove),
);
