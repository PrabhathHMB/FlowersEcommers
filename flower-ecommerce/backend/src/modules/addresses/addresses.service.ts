import type { Address, AddressType, Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma";
import { Errors } from "../../common/errors";
import type {
  CreateAddressInput,
  ListAddressesQuery,
  UpdateAddressInput,
} from "./addresses.schemas";

export interface AddressDto {
  id: string;
  label: string | null;
  type: AddressType;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  district: string | null;
  province: string | null;
  postalCode: string | null;
  country: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toAddressDto(a: Address): AddressDto {
  return {
    id: a.id,
    label: a.label,
    type: a.type,
    recipientName: a.fullName,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2,
    city: a.city,
    district: a.district,
    province: a.province,
    postalCode: a.postalCode,
    country: a.country,
    isDefault: a.isDefault,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

/**
 * Returns the AddressTypes whose default flag conflicts with setting `targetType` as default.
 * - Setting SHIPPING default clears SHIPPING defaults and downgrades BOTH defaults to BILLING-only
 *   or clears BOTH defaults so at most one default exists per purpose (SHIPPING, BILLING).
 * Rules:
 *   SHIPPING conflicts with [SHIPPING, BOTH]
 *   BILLING  conflicts with [BILLING, BOTH]
 *   BOTH     conflicts with [SHIPPING, BILLING, BOTH]
 */
function conflictingTypesFor(targetType: AddressType): AddressType[] {
  if (targetType === "SHIPPING") return ["SHIPPING", "BOTH"];
  if (targetType === "BILLING") return ["BILLING", "BOTH"];
  return ["SHIPPING", "BILLING", "BOTH"];
}

async function clearConflictingDefaults(
  tx: Prisma.TransactionClient,
  userId: string,
  targetType: AddressType,
  excludeAddressId?: string,
) {
  // Serialize per-user default transitions by locking the user row inside the transaction.
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;

  const conflicts = conflictingTypesFor(targetType);

  // If a `BOTH` default exists and only one purpose (e.g. SHIPPING) is being overridden,
  // clearing `isDefault` on overlapping types guarantees at most 1 default per purpose.
  await tx.address.updateMany({
    where: {
      userId,
      deletedAt: null,
      isDefault: true,
      type: { in: conflicts },
      ...(excludeAddressId ? { id: { not: excludeAddressId } } : {}),
    },
    data: { isDefault: false },
  });
}

async function findOwnedAddressOrThrow(userId: string, addressId: string): Promise<Address> {
  const address = await prisma.address.findFirst({
    where: { id: addressId, userId, deletedAt: null },
  });
  if (!address) {
    throw Errors.notFound("Address not found");
  }
  return address;
}

export const addressesService = {
  async list(userId: string, query: ListAddressesQuery): Promise<AddressDto[]> {
    const typeFilter: Prisma.AddressWhereInput = query.type
      ? query.type === "BOTH"
        ? { type: "BOTH" }
        : { type: { in: [query.type, "BOTH"] } }
      : {};

    const rows = await prisma.address.findMany({
      where: {
        userId,
        deletedAt: null,
        ...typeFilter,
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return rows.map(toAddressDto);
  },

  async getById(userId: string, addressId: string): Promise<AddressDto> {
    const row = await findOwnedAddressOrThrow(userId, addressId);
    return toAddressDto(row);
  },

  async create(userId: string, input: CreateAddressInput): Promise<AddressDto> {
    const created = await prisma.$transaction(async (tx) => {
      // Lock user row to prevent concurrent default races
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;

      // Automatically promote to default if user has no default covering this purpose yet
      const conflicts = conflictingTypesFor(input.type);
      const existingPurposeDefault = await tx.address.count({
        where: {
          userId,
          deletedAt: null,
          isDefault: true,
          type: { in: conflicts },
        },
      });

      const shouldBeDefault = input.isDefault || existingPurposeDefault === 0;

      if (shouldBeDefault) {
        await tx.address.updateMany({
          where: {
            userId,
            deletedAt: null,
            isDefault: true,
            type: { in: conflicts },
          },
          data: { isDefault: false },
        });
      }

      return tx.address.create({
        data: {
          userId,
          label: input.label ?? null,
          type: input.type,
          fullName: input.recipientName,
          phone: input.phone,
          line1: input.line1,
          line2: input.line2 ?? null,
          city: input.city,
          district: input.district ?? null,
          province: input.province ?? null,
          postalCode: input.postalCode ?? null,
          country: input.country,
          isDefault: shouldBeDefault,
        },
      });
    });

    return toAddressDto(created);
  },

  async update(
    userId: string,
    addressId: string,
    input: UpdateAddressInput,
  ): Promise<AddressDto> {
    const existing = await findOwnedAddressOrThrow(userId, addressId);

    const nextType = input.type ?? existing.type;
    const nextDefault = input.isDefault ?? existing.isDefault;

    const updated = await prisma.$transaction(async (tx) => {
      if (nextDefault) {
        await clearConflictingDefaults(tx, userId, nextType, addressId);
      }

      return tx.address.update({
        where: { id: addressId },
        data: {
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.recipientName !== undefined ? { fullName: input.recipientName } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.line1 !== undefined ? { line1: input.line1 } : {}),
          ...(input.line2 !== undefined ? { line2: input.line2 } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.district !== undefined ? { district: input.district } : {}),
          ...(input.province !== undefined ? { province: input.province } : {}),
          ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
          ...(input.country !== undefined ? { country: input.country } : {}),
          ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        },
      });
    });

    return toAddressDto(updated);
  },

  async setDefault(userId: string, addressId: string): Promise<AddressDto> {
    const existing = await findOwnedAddressOrThrow(userId, addressId);

    const updated = await prisma.$transaction(async (tx) => {
      await clearConflictingDefaults(tx, userId, existing.type, addressId);
      return tx.address.update({
        where: { id: addressId },
        data: { isDefault: true },
      });
    });

    return toAddressDto(updated);
  },

  async remove(userId: string, addressId: string): Promise<void> {
    const existing = await findOwnedAddressOrThrow(userId, addressId);

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;

      await tx.address.update({
        where: { id: addressId },
        data: { deletedAt: new Date(), isDefault: false },
      });

      // If we deleted a default address, promote the most recent remaining compatible address
      if (existing.isDefault) {
        const replacement = await tx.address.findFirst({
          where: {
            userId,
            deletedAt: null,
            type: existing.type,
          },
          orderBy: { createdAt: "desc" },
        });

        if (replacement) {
          await clearConflictingDefaults(tx, userId, replacement.type, replacement.id);
          await tx.address.update({
            where: { id: replacement.id },
            data: { isDefault: true },
          });
        }
      }
    });
  },
};
