import { z } from "zod";
import { slugSchema } from "../../common/slug";

const boolQuery = z
  .enum(["true", "false"])
  .transform((v) => v === "true");

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, "Category name is required").max(120),
  slug: slugSchema.optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  imageUrl: z.string().trim().url("Must be a valid URL").max(1024).nullable().optional(),
  imagePublicId: z.string().trim().max(255).nullable().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    slug: slugSchema.optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    imageUrl: z.string().trim().url("Must be a valid URL").max(1024).nullable().optional(),
    imagePublicId: z.string().trim().max(255).nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10000).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

export const reorderCategoriesSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        sortOrder: z.number().int().min(0).max(10000),
      }),
    )
    .min(1),
});

export const adminListCategoriesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  isActive: boolQuery.optional(),
  includeDeleted: boolQuery.optional(),
});

export const deleteCategoryQuerySchema = z.object({
  reassignToCategoryId: z.string().uuid().optional(),
});

export const categorySlugParamSchema = z.object({
  slug: slugSchema,
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type ReorderCategoriesInput = z.infer<typeof reorderCategoriesSchema>;
export type AdminListCategoriesQuery = z.infer<typeof adminListCategoriesQuerySchema>;
export type DeleteCategoryQuery = z.infer<typeof deleteCategoryQuerySchema>;
