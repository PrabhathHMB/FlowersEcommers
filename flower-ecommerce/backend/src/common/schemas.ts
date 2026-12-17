import { z } from "zod";
import { normalizeSriLankanPhone } from "./phone";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address")
  .max(190);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[0-9]/, "Password must contain a number");

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeSriLankanPhone(v);
    if (!n) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid Sri Lankan phone number" });
      return z.NEVER;
    }
    return n;
  });

export const nameSchema = z.string().trim().min(1, "Required").max(80);
export const uuidParam = z.object({ id: z.string().uuid("Invalid id") });
