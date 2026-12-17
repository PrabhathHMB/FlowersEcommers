import { z } from "zod";
import { emailSchema, nameSchema, phoneSchema } from "../../common/schemas";

export const updateProfileSchema = z
  .object({
    firstName: nameSchema.optional(),
    lastName: nameSchema.optional(),
    phone: z.union([phoneSchema, z.null()]).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

export const updateAccountSchema = z
  .object({
    email: emailSchema.optional(),
    firstName: nameSchema.optional(),
    lastName: nameSchema.optional(),
    phone: z.union([phoneSchema, z.null()]).optional(),
    currentPassword: z.string().min(1).max(128).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  })
  .refine((d) => !d.email || Boolean(d.currentPassword), {
    message: "Current password is required when updating email",
    path: ["currentPassword"],
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
