import { z } from "zod";
import { phoneSchema } from "../../common/schemas";

export const addressTypeSchema = z.enum(["SHIPPING", "BILLING", "BOTH"]);

const baseFields = {
  label: z.string().trim().min(1).max(60).nullable().optional(),
  type: addressTypeSchema.default("SHIPPING"),
  recipientName: z.string().trim().min(1, "Recipient name is required").max(120),
  phone: phoneSchema,
  line1: z.string().trim().min(2, "Address line 1 is required").max(190),
  line2: z.string().trim().max(190).nullable().optional(),
  city: z.string().trim().min(2, "City is required").max(100),
  district: z.string().trim().max(100).nullable().optional(),
  province: z.string().trim().max(100).nullable().optional(),
  postalCode: z.string().trim().max(20).nullable().optional(),
  country: z.string().trim().min(2).max(80).default("Sri Lanka"),
  isDefault: z.boolean().default(false),
};

export const createAddressSchema = z.object(baseFields);

export const updateAddressSchema = z
  .object({
    label: baseFields.label,
    type: addressTypeSchema.optional(),
    recipientName: baseFields.recipientName.optional(),
    phone: phoneSchema.optional(),
    line1: baseFields.line1.optional(),
    line2: baseFields.line2,
    city: baseFields.city.optional(),
    district: baseFields.district,
    province: baseFields.province,
    postalCode: baseFields.postalCode,
    country: z.string().trim().min(2).max(80).optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

export const listAddressesQuerySchema = z.object({
  type: addressTypeSchema.optional(),
});

export type CreateAddressInput = z.infer<typeof createAddressSchema>;
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
export type ListAddressesQuery = z.infer<typeof listAddressesQuerySchema>;
