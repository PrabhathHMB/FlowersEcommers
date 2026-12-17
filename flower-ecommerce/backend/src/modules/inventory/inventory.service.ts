import type { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma";
import { Errors } from "../../common/errors";
import { recordAuditLog, type AuditEntryInput } from "../../common/audit";
import type {
  AdjustStockInput,
  ListInventoryQuery,
  ListMovementsQuery,
  SetStockInput,
} from "./inventory.schemas";

type AuditActor = Pick<AuditEntryInput, "actorId" | "ipAddress" | "userAgent">;

const inventoryWithContextInclude = {
  variant: {
    include: {
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          sku: true,
          status: true,
          isAvailable: true,
          categoryId: true,
          category: { select: { id: true, name: true, slug: true } },
        },
      },
    },
  },
} satisfies Prisma.InventoryInclude;

type InventoryWithContext = Prisma.InventoryGetPayload<{
  include: typeof inventoryWithContextInclude;
}>;

export function toInventoryDto(inv: InventoryWithContext) {
  const availableStock = Math.max(0, inv.onHand - inv.reserved);
  const isOutOfStock = availableStock === 0;
  const isLowStock = availableStock <= inv.lowStockThreshold;

  return {
    id: inv.id,
    variantId: inv.variantId,
    onHand: inv.onHand,
    reserved: inv.reserved,
    availableStock,
    lowStockThreshold: inv.lowStockThreshold,
    isLowStock,
    isOutOfStock,
    version: inv.version,
    updatedAt: inv.updatedAt.toISOString(),
    variant: {
      id: inv.variant.id,
      name: inv.variant.name,
      sku: inv.variant.sku,
      price: Number(inv.variant.price),
      isActive: inv.variant.isActive,
    },
    product: inv.variant.product,
  };
}

const movementInclude = {
  variant: {
    select: {
      id: true,
      name: true,
      sku: true,
      product: { select: { id: true, name: true, slug: true } },
    },
  },
  actor: {
    select: { id: true, email: true, firstName: true, lastName: true },
  },
} satisfies Prisma.StockMovementInclude;

type MovementRecord = Prisma.StockMovementGetPayload<{ include: typeof movementInclude }>;

export function toStockMovementDto(m: MovementRecord) {
  return {
    id: m.id,
    inventoryId: m.inventoryId,
    variantId: m.variantId,
    type: m.type,
    previousQuantity: m.onHandBefore,
    newQuantity: m.onHandAfter,
    adjustmentQuantity: m.quantity,
    previousReserved: m.reservedBefore,
    newReserved: m.reservedAfter,
    reservedDelta: m.reservedDelta,
    reason: m.reason,
    orderId: m.orderId,
    actorId: m.actorId,
    actor: m.actor,
    variant: m.variant,
    createdAt: m.createdAt.toISOString(),
  };
}

interface LockedInventoryRow {
  id: string;
  variantId: string;
  onHand: number;
  reserved: number;
  lowStockThreshold: number;
  version: number;
}

async function lockInventoryByVariantId(
  tx: Prisma.TransactionClient,
  variantId: string,
): Promise<LockedInventoryRow> {
  const rows = await tx.$queryRaw<LockedInventoryRow[]>`
    SELECT id, variantId, onHand, reserved, lowStockThreshold, version
    FROM Inventory
    WHERE variantId = ${variantId}
    FOR UPDATE
  `;

  if (rows.length === 0) {
    throw Errors.notFound("Inventory record not found for variant", "INVENTORY_NOT_FOUND");
  }

  return rows[0];
}

async function getLowStockInventoryIds(): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT inv.id
    FROM Inventory inv
    INNER JOIN ProductVariant pv ON pv.id = inv.variantId
    INNER JOIN Product p ON p.id = pv.productId
    WHERE pv.deletedAt IS NULL
      AND p.deletedAt IS NULL
      AND (inv.onHand - inv.reserved) <= inv.lowStockThreshold
  `;
  return rows.map((r) => r.id);
}

export const inventoryService = {
  async list(query: ListInventoryQuery) {
    let lowStockFilter: Prisma.InventoryWhereInput = {};
    if (query.lowStockOnly) {
      const lowIds = await getLowStockInventoryIds();
      lowStockFilter = { id: { in: lowIds } };
    }

    const where: Prisma.InventoryWhereInput = {
      ...lowStockFilter,
      variant: {
        deletedAt: null,
        product: {
          deletedAt: null,
          ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        },
        ...(query.search
          ? {
              OR: [
                { sku: { contains: query.search } },
                { name: { contains: query.search } },
                { product: { name: { contains: query.search } } },
              ],
            }
          : {}),
      },
    };

    const skip = (query.page - 1) * query.limit;

    const [total, rows] = await Promise.all([
      prisma.inventory.count({ where }),
      prisma.inventory.findMany({
        where,
        orderBy: [{ onHand: "asc" }, { updatedAt: "desc" }],
        skip,
        take: query.limit,
        include: inventoryWithContextInclude,
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / query.limit));

    return {
      items: rows.map(toInventoryDto),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPrevPage: query.page > 1,
      },
    };
  },

  async listLowStockAlerts(limit = 50) {
    const lowIds = await getLowStockInventoryIds();
    if (lowIds.length === 0) return [];

    const rows = await prisma.inventory.findMany({
      where: { id: { in: lowIds } },
      orderBy: [{ onHand: "asc" }],
      take: limit,
      include: inventoryWithContextInclude,
    });

    return rows.map(toInventoryDto);
  },

  async getByVariantId(variantId: string) {
    const row = await prisma.inventory.findFirst({
      where: {
        variantId,
        variant: { deletedAt: null, product: { deletedAt: null } },
      },
      include: inventoryWithContextInclude,
    });

    if (!row) {
      throw Errors.notFound("Inventory record not found", "INVENTORY_NOT_FOUND");
    }

    const recentMovements = await prisma.stockMovement.findMany({
      where: { variantId },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: movementInclude,
    });

    return {
      inventory: toInventoryDto(row),
      recentMovements: recentMovements.map(toStockMovementDto),
    };
  },

  /**
   * Sets exact stock on hand inside a row-locked transaction.
   * Rejects negative stock or setting onHand below currently reserved stock.
   */
  async setStock(variantId: string, input: SetStockInput, actor: AuditActor) {
    await prisma.$transaction(async (tx) => {
      const current = await lockInventoryByVariantId(tx, variantId);

      if (input.onHand < 0) {
        throw Errors.badRequest("Stock on hand cannot be negative", "NEGATIVE_STOCK_NOT_ALLOWED");
      }

      if (input.onHand < current.reserved) {
        throw Errors.conflict(
          `Cannot set on-hand stock (${input.onHand}) below currently reserved stock (${current.reserved})`,
          "STOCK_BELOW_RESERVED",
        );
      }

      const delta = input.onHand - current.onHand;
      const nextThreshold = input.lowStockThreshold ?? current.lowStockThreshold;

      const updated = await tx.inventory.updateMany({
        where: { id: current.id, version: current.version },
        data: {
          onHand: input.onHand,
          lowStockThreshold: nextThreshold,
          version: { increment: 1 },
        },
      });

      if (updated.count !== 1) {
        throw Errors.conflict("Concurrent inventory modification detected; please retry", "CONCURRENT_STOCK_CONFLICT");
      }

      await tx.stockMovement.create({
        data: {
          inventoryId: current.id,
          variantId,
          type: delta > 0 ? "RESTOCK" : "ADJUSTMENT",
          quantity: delta,
          reservedDelta: 0,
          onHandBefore: current.onHand,
          onHandAfter: input.onHand,
          reservedBefore: current.reserved,
          reservedAfter: current.reserved,
          reason: input.reason,
          actorId: actor.actorId ?? null,
        },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "inventory.set_stock",
        entityType: "Inventory",
        entityId: current.id,
        metadata: {
          variantId,
          previousQuantity: current.onHand,
          newQuantity: input.onHand,
          adjustmentQuantity: delta,
          reason: input.reason,
        },
      });
    });

    return this.getByVariantId(variantId);
  },

  /**
   * Adjusts stock by a signed delta inside a row-locked transaction.
   * Guarantees newOnHand >= 0 and newOnHand >= reserved (availableStock >= 0).
   */
  async adjustStock(variantId: string, input: AdjustStockInput, actor: AuditActor) {
    await prisma.$transaction(async (tx) => {
      const current = await lockInventoryByVariantId(tx, variantId);
      const newOnHand = current.onHand + input.adjustment;

      if (newOnHand < 0) {
        throw Errors.conflict(
          `Stock adjustment (${input.adjustment}) would result in negative stock (${newOnHand})`,
          "NEGATIVE_STOCK_NOT_ALLOWED",
        );
      }

      if (newOnHand < current.reserved) {
        throw Errors.conflict(
          `Stock adjustment (${input.adjustment}) would drop on-hand stock (${newOnHand}) below reserved stock (${current.reserved})`,
          "STOCK_BELOW_RESERVED",
        );
      }

      const nextThreshold = input.lowStockThreshold ?? current.lowStockThreshold;

      const updated = await tx.inventory.updateMany({
        where: { id: current.id, version: current.version },
        data: {
          onHand: newOnHand,
          lowStockThreshold: nextThreshold,
          version: { increment: 1 },
        },
      });

      if (updated.count !== 1) {
        throw Errors.conflict("Concurrent inventory modification detected; please retry", "CONCURRENT_STOCK_CONFLICT");
      }

      await tx.stockMovement.create({
        data: {
          inventoryId: current.id,
          variantId,
          type: input.type,
          quantity: input.adjustment,
          reservedDelta: 0,
          onHandBefore: current.onHand,
          onHandAfter: newOnHand,
          reservedBefore: current.reserved,
          reservedAfter: current.reserved,
          reason: input.reason,
          actorId: actor.actorId ?? null,
        },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "inventory.adjust_stock",
        entityType: "Inventory",
        entityId: current.id,
        metadata: {
          variantId,
          type: input.type,
          previousQuantity: current.onHand,
          newQuantity: newOnHand,
          adjustmentQuantity: input.adjustment,
          reason: input.reason,
        },
      });
    });

    return this.getByVariantId(variantId);
  },

  /**
   * Atomically reserves stock for an order item, preventing overselling under concurrent buyers.
   * Designed for checkout transactions while keeping StockMovement ledger & invariants intact.
   */
  async reserveStockInTx(
    tx: Prisma.TransactionClient,
    params: {
      variantId: string;
      quantity: number;
      reason: string;
      orderId?: string | null;
      actorId?: string | null;
    },
  ) {
    if (!Number.isInteger(params.quantity) || params.quantity <= 0) {
      throw Errors.badRequest("Reservation quantity must be a positive integer", "INVALID_QUANTITY");
    }

    const current = await lockInventoryByVariantId(tx, params.variantId);
    const available = current.onHand - current.reserved;

    if (available < params.quantity) {
      throw Errors.conflict(
        `Insufficient available stock (requested ${params.quantity}, available ${available})`,
        "INSUFFICIENT_STOCK",
      );
    }

    const newReserved = current.reserved + params.quantity;

    const affected = await tx.$executeRaw`
      UPDATE Inventory
      SET reserved = reserved + ${params.quantity},
          version = version + 1,
          updatedAt = CURRENT_TIMESTAMP(3)
      WHERE id = ${current.id}
        AND version = ${current.version}
        AND (onHand - reserved) >= ${params.quantity}
    `;

    if (affected !== 1) {
      throw Errors.conflict("Insufficient available stock under concurrent checkout", "INSUFFICIENT_STOCK");
    }

    await tx.stockMovement.create({
      data: {
        inventoryId: current.id,
        variantId: params.variantId,
        type: "RESERVE",
        quantity: 0,
        reservedDelta: params.quantity,
        onHandBefore: current.onHand,
        onHandAfter: current.onHand,
        reservedBefore: current.reserved,
        reservedAfter: newReserved,
        reason: params.reason,
        orderId: params.orderId ?? null,
        actorId: params.actorId ?? null,
      },
    });

    return {
      inventoryId: current.id,
      onHand: current.onHand,
      reserved: newReserved,
      availableStock: current.onHand - newReserved,
    };
  },

  async listMovements(query: ListMovementsQuery) {
    const where: Prisma.StockMovementWhereInput = {
      ...(query.variantId ? { variantId: query.variantId } : {}),
      ...(query.type ? { type: query.type } : {}),
    };

    const skip = (query.page - 1) * query.limit;

    const [total, rows] = await Promise.all([
      prisma.stockMovement.count({ where }),
      prisma.stockMovement.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
        include: movementInclude,
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / query.limit));

    return {
      movements: rows.map(toStockMovementDto),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPrevPage: query.page > 1,
      },
    };
  },
};
