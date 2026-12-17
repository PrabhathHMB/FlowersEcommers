import type { User } from "@prisma/client";

export interface PublicUserDto {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: User["role"];
  isActive: boolean;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Explicitly strips passwordHash, deletedAt, and any token relations.
 */
export function toPublicUser(
  user: Pick<
    User,
    | "id"
    | "email"
    | "firstName"
    | "lastName"
    | "phone"
    | "role"
    | "isActive"
    | "emailVerifiedAt"
    | "lastLoginAt"
    | "createdAt"
    | "updatedAt"
  >,
): PublicUserDto {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
