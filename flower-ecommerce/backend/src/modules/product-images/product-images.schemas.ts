import { z } from "zod";

const boolOrStringBool = z.preprocess((v) => {
  if (v === "true" || v === true) return true;
  if (v === "false" || v === false) return false;
  return v;
}, z.boolean());

export const signImageUploadSchema = z.object({
  folder: z.enum(["products", "categories"]).default("products"),
  publicId: z
    .string()
    .trim()
    .max(120)
    .regex(/^[A-Za-z0-9/_-]+$/, "Invalid publicId characters")
    .optional(),
});

export const uploadProductImageFieldsSchema = z.object({
  alt: z.string().trim().max(255).optional(),
  sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
  isPrimary: boolOrStringBool.optional(),
});

export const registerProductImageSchema = z.object({
  url: z
    .string()
    .trim()
    .url("Valid HTTPS image URL is required")
    .max(1024)
    .refine((u) => u.startsWith("https://"), "Image URL must use HTTPS"),
  publicId: z.string().trim().max(255).nullable().optional(),
  alt: z.string().trim().max(255).nullable().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  isPrimary: z.boolean().optional(),
});

export const updateProductImageSchema = z
  .object({
    alt: z.string().trim().max(255).nullable().optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
    isPrimary: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

export const reorderProductImagesSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        sortOrder: z.number().int().min(0).max(1000),
      }),
    )
    .min(1),
});

export const productImageParamsSchema = z.object({
  productId: z.string().uuid(),
  imageId: z.string().uuid(),
});

export type SignImageUploadInput = z.infer<typeof signImageUploadSchema>;
export type UploadProductImageFields = z.infer<typeof uploadProductImageFieldsSchema>;
export type RegisterProductImageInput = z.infer<typeof registerProductImageSchema>;
export type UpdateProductImageInput = z.infer<typeof updateProductImageSchema>;
export type ReorderProductImagesInput = z.infer<typeof reorderProductImagesSchema>;
