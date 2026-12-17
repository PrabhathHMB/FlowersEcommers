import argon2 from "argon2";
import { prisma } from "../../database/prisma";
import { Errors } from "../../common/errors";
import { toPublicUser, type PublicUserDto } from "./users.mapper";
import type { UpdateAccountInput, UpdateProfileInput } from "./users.schemas";

export interface CustomerDetailsDto {
  user: PublicUserDto;
  summary: {
    addressCount: number;
    orderCount: number;
    wishlistCount: number;
    unreadNotificationCount: number;
  };
  defaultAddresses: {
    shippingId: string | null;
    billingId: string | null;
  };
}

async function getActiveUserOrThrow(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt !== null) {
    throw Errors.notFound("User account not found");
  }
  if (!user.isActive) {
    throw Errors.forbidden("Account is deactivated", "ACCOUNT_INACTIVE");
  }
  return user;
}

export const usersService = {
  async getMe(userId: string): Promise<PublicUserDto> {
    const user = await getActiveUserOrThrow(userId);
    return toPublicUser(user);
  },

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<PublicUserDto> {
    await getActiveUserOrThrow(userId);

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
    });

    return toPublicUser(updated);
  },

  async getCustomerDetails(userId: string): Promise<CustomerDetailsDto> {
    const user = await getActiveUserOrThrow(userId);

    const [addressCount, orderCount, wishlist, unreadNotificationCount, defaultAddresses] =
      await Promise.all([
        prisma.address.count({ where: { userId, deletedAt: null } }),
        prisma.order.count({ where: { userId } }),
        prisma.wishlist.findUnique({
          where: { userId },
          include: { _count: { select: { items: true } } },
        }),
        prisma.notification.count({ where: { userId, readAt: null } }),
        prisma.address.findMany({
          where: { userId, deletedAt: null, isDefault: true },
          select: { id: true, type: true },
        }),
      ]);

    const shippingDefault =
      defaultAddresses.find((a) => a.type === "SHIPPING" || a.type === "BOTH")?.id ?? null;
    const billingDefault =
      defaultAddresses.find((a) => a.type === "BILLING" || a.type === "BOTH")?.id ?? null;

    return {
      user: toPublicUser(user),
      summary: {
        addressCount,
        orderCount,
        wishlistCount: wishlist?._count.items ?? 0,
        unreadNotificationCount,
      },
      defaultAddresses: {
        shippingId: shippingDefault,
        billingId: billingDefault,
      },
    };
  },

  async updateAccount(userId: string, input: UpdateAccountInput): Promise<PublicUserDto> {
    const user = await getActiveUserOrThrow(userId);

    let emailChanging = false;
    if (input.email && input.email !== user.email) {
      if (!input.currentPassword) {
        throw Errors.badRequest("Current password is required to change email", "VALIDATION_ERROR");
      }
      const valid = await argon2
        .verify(user.passwordHash, input.currentPassword)
        .catch(() => false);
      if (!valid) {
        throw Errors.unauthorized("Current password is incorrect", "INVALID_CURRENT_PASSWORD");
      }

      const taken = await prisma.user.findUnique({
        where: { email: input.email },
        select: { id: true },
      });
      if (taken && taken.id !== userId) {
        throw Errors.conflict("Email address is already in use", "EMAIL_ALREADY_REGISTERED");
      }
      emailChanging = true;
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(emailChanging && input.email ? { email: input.email, emailVerifiedAt: null } : {}),
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
    });

    return toPublicUser(updated);
  },

  /** Admin-only customer lookup (protected via authorize("ADMIN") in routes). */
  async getUserByIdForAdmin(targetUserId: string): Promise<PublicUserDto> {
    const user = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user || user.deletedAt !== null) {
      throw Errors.notFound("Customer not found");
    }
    return toPublicUser(user);
  },
};
