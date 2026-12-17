import { z } from "zod";

const boolQuery = z
  .enum(["true", "false"])
  .transform((v) => v === "true");

export const variantIdParamSchema = z.object({
  variantId: z.string().uuid("Valid variantId is required"),
});

export const listInventoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
  categoryId: z.string().uuid().optional(),
  lowStockOnly: boolQuery.optional(),
});

export const setStockSchema = z.object({
  onHand: z.number().int().min(0, "Stock on hand cannot be negative").max(1_000_000),
  lowStockThreshold: z.number().int().min(0).max(10_000).optional(),
  reason: z.string().trim().min(3, "A reason is required for stock updates").max(255),
});

export const adjustStockSchema = z.object({
  adjustment: z
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((n) => n !== 0, "Adjustment quantity cannot be zero"),
  type: z.enum(["RESTOCK", "ADJUSTMENT", "RETURN"]).default("ADJUSTMENT"),
  lowStockThreshold: z.number().int().min(0).max(10_000).optional(),
  reason: z.string().trim().min(3, "A reason is required for stock adjustments").max(255),
});

export const listMovementsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  variantId: z.string().uuid().optional(),
  type: z
    .enum([
      "INITIAL",
      "RESTOCK",
      "ADJUSTMENT",
      "RESERVE",
      "RELEASE",
      "SALE",
      "CANCELLATION_RETURN",
      "RETURN",
    ])
    .optional(),
});

export type ListInventoryQuery = z.infer<typeof listInventoryQuerySchema>;
export type SetStockInput = z.infer<typeof setStockSchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;
