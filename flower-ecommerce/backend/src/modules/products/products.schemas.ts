import { z } from "zod";
import { slugSchema } from "../../common/slug";

const boolQuery = z
  .enum(["true", "false"])
  .transform((v) => v === "true");

const moneySchema = z.coerce
  .number()
  .min(0, "Price must be zero or positive")
  .max(99_999_999.99, "Price exceeds maximum allowed")
  .refine((n) => Number.isFinite(n), "Invalid price");

export const productStatusSchema = z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]);

export const createVariantNestedSchema = z.object({
  name: z.string().trim().min(1, "Variant name is required").max(120),
  sku: z
    .string()
    .trim()
    .min(2, "Variant SKU is required")
    .max(80)
    .regex(/^[A-Za-z0-9._-]+$/, "SKU may only contain letters, numbers, dots, underscores, and hyphens"),
  description: z.string().trim().max(500).nullable().optional(),
  price: moneySchema,
  compareAtPrice: moneySchema.nullable().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
  initialStock: z.number().int().min(0, "Initial stock cannot be negative").max(1_000_000).default(0),
  lowStockThreshold: z.number().int().min(0).max(10_000).default(5),
});

export const updateVariantSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    sku: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[A-Za-z0-9._-]+$/, "SKU may only contain letters, numbers, dots, underscores, and hyphens")
      .optional(),
    description: z.string().trim().max(500).nullable().optional(),
    price: moneySchema.optional(),
    compareAtPrice: moneySchema.nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

export const createProductSchema = z.object({
  name: z.string().trim().min(2, "Product name is required").max(180),
  slug: slugSchema.optional(),
  sku: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Za-z0-9._-]+$/, "SKU may only contain letters, numbers, dots, underscores, and hyphens")
    .nullable()
    .optional(),
  categoryId: z.string().uuid("Valid categoryId is required"),
  shortDescription: z.string().trim().max(500).nullable().optional(),
  description: z.string().trim().min(5, "Product description is required").max(20_000),
  seoTitle: z.string().trim().max(190).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional(),
  basePrice: moneySchema.optional(),
  status: productStatusSchema.default("DRAFT"),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  variants: z.array(createVariantNestedSchema).min(1, "At least one product variant is required").max(25),
});

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(180).optional(),
    slug: slugSchema.optional(),
    sku: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[A-Za-z0-9._-]+$/, "SKU may only contain letters, numbers, dots, underscores, and hyphens")
      .nullable()
      .optional(),
    categoryId: z.string().uuid().optional(),
    shortDescription: z.string().trim().max(500).nullable().optional(),
    description: z.string().trim().min(5).max(20_000).optional(),
    seoTitle: z.string().trim().max(190).nullable().optional(),
    seoDescription: z.string().trim().max(320).nullable().optional(),
    basePrice: moneySchema.optional(),
    status: productStatusSchema.optional(),
    isAvailable: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

export const updateProductStatusSchema = z.object({
  status: productStatusSchema,
  isAvailable: z.boolean().optional(),
});

export const updateProductFeaturedSchema = z.object({
  isFeatured: z.boolean(),
});

export const publicListProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(160).optional(), // category slug or UUID
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  featured: boolQuery.optional(),
  available: boolQuery.optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "popularity"]).default("newest"),
});

export const featuredProductsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(24).default(8),
});

export const adminListProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  categoryId: z.string().uuid().optional(),
  status: productStatusSchema.optional(),
  featured: boolQuery.optional(),
  includeDeleted: boolQuery.optional(),
  sort: z.enum(["newest", "updated", "price_asc", "price_desc", "name"]).default("newest"),
});

export const productSlugParamSchema = z.object({
  slug: slugSchema,
});

export const variantParamsSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid(),
});

export const productIdParamSchema = z.object({
  productId: z.string().uuid(),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type CreateVariantInput = z.infer<typeof createVariantNestedSchema>;
export type UpdateVariantInput = z.infer<typeof updateVariantSchema>;
export type PublicListProductsQuery = z.infer<typeof publicListProductsQuerySchema>;
export type AdminListProductsQuery = z.infer<typeof adminListProductsQuerySchema>;
