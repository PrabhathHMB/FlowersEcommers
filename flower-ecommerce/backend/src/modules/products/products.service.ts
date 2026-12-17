import type { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma";
import { Errors } from "../../common/errors";
import { toSlug } from "../../common/slug";
import { recordAuditLog, type AuditEntryInput } from "../../common/audit";
import type {
  AdminListProductsQuery,
  CreateProductInput,
  CreateVariantInput,
  PublicListProductsQuery,
  UpdateProductInput,
  UpdateVariantInput,
} from "./products.schemas";

type AuditActor = Pick<AuditEntryInput, "actorId" | "ipAddress" | "userAgent">;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const publicProductInclude = {
  category: {
    select: { id: true, name: true, slug: true },
  },
  images: {
    orderBy: [{ isPrimary: "desc" as const }, { sortOrder: "asc" as const }],
    select: { id: true, url: true, alt: true, sortOrder: true, isPrimary: true },
  },
  variants: {
    where: { isActive: true, deletedAt: null },
    orderBy: [{ sortOrder: "asc" as const }, { price: "asc" as const }],
    include: {
      inventory: {
        select: { onHand: true, reserved: true },
      },
    },
  },
} satisfies Prisma.ProductInclude;

const adminProductInclude = {
  category: {
    select: { id: true, name: true, slug: true, isActive: true },
  },
  images: {
    orderBy: [{ isPrimary: "desc" as const }, { sortOrder: "asc" as const }],
  },
  variants: {
    where: { deletedAt: null },
    orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
    include: {
      inventory: true,
    },
  },
} satisfies Prisma.ProductInclude;

type PublicProductRecord = Prisma.ProductGetPayload<{ include: typeof publicProductInclude }>;
type AdminProductRecord = Prisma.ProductGetPayload<{ include: typeof adminProductInclude }>;

export function toPublicProductDto(p: PublicProductRecord) {
  const variants = p.variants.map((v) => {
    const onHand = v.inventory?.onHand ?? 0;
    const reserved = v.inventory?.reserved ?? 0;
    const availableStock = Math.max(0, onHand - reserved);
    return {
      id: v.id,
      name: v.name,
      sku: v.sku,
      description: v.description,
      price: Number(v.price),
      compareAtPrice: v.compareAtPrice !== null ? Number(v.compareAtPrice) : null,
      sortOrder: v.sortOrder,
      availableStock,
      inStock: p.isAvailable && availableStock > 0,
    };
  });

  const inStock = p.isAvailable && variants.some((v) => v.availableStock > 0);
  const primaryImage = p.images.find((i) => i.isPrimary) ?? p.images[0] ?? null;

  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    shortDescription: p.shortDescription,
    description: p.description,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    basePrice: Number(p.basePrice),
    currency: "LKR",
    isFeatured: p.isFeatured,
    isAvailable: p.isAvailable,
    inStock,
    avgRating: Number(p.avgRating),
    reviewCount: p.reviewCount,
    category: p.category,
    primaryImage: primaryImage ? { id: primaryImage.id, url: primaryImage.url, alt: primaryImage.alt } : null,
    images: p.images,
    variants,
  };
}

export function toAdminProductDto(p: AdminProductRecord) {
  const variants = p.variants.map((v) => {
    const onHand = v.inventory?.onHand ?? 0;
    const reserved = v.inventory?.reserved ?? 0;
    const availableStock = Math.max(0, onHand - reserved);
    const lowStockThreshold = v.inventory?.lowStockThreshold ?? 5;
    return {
      id: v.id,
      productId: v.productId,
      name: v.name,
      sku: v.sku,
      description: v.description,
      price: Number(v.price),
      compareAtPrice: v.compareAtPrice !== null ? Number(v.compareAtPrice) : null,
      isActive: v.isActive,
      sortOrder: v.sortOrder,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
      inventory: v.inventory
        ? {
            id: v.inventory.id,
            onHand,
            reserved,
            availableStock,
            lowStockThreshold,
            isLowStock: availableStock <= lowStockThreshold,
            updatedAt: v.inventory.updatedAt.toISOString(),
          }
        : null,
    };
  });

  const totalAvailableStock = variants
    .filter((v) => v.isActive)
    .reduce((acc, v) => acc + (v.inventory?.availableStock ?? 0), 0);

  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    categoryId: p.categoryId,
    category: p.category,
    shortDescription: p.shortDescription,
    description: p.description,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    basePrice: Number(p.basePrice),
    currency: "LKR",
    status: p.status,
    isAvailable: p.isAvailable,
    isFeatured: p.isFeatured,
    soldCount: p.soldCount,
    avgRating: Number(p.avgRating),
    reviewCount: p.reviewCount,
    totalAvailableStock,
    images: p.images.map((i) => ({
      id: i.id,
      url: i.url,
      publicId: i.publicId,
      alt: i.alt,
      sortOrder: i.sortOrder,
      isPrimary: i.isPrimary,
      createdAt: i.createdAt.toISOString(),
    })),
    variants,
    deletedAt: p.deletedAt ? p.deletedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

async function syncProductBasePrice(
  tx: Prisma.TransactionClient,
  productId: string,
): Promise<void> {
  const activeVariants = await tx.productVariant.findMany({
    where: { productId, isActive: true, deletedAt: null },
    select: { price: true },
  });

  if (activeVariants.length === 0) return;

  let minPrice = Number(activeVariants[0].price);
  for (const v of activeVariants) {
    const val = Number(v.price);
    if (val < minPrice) minPrice = val;
  }

  await tx.product.update({
    where: { id: productId },
    data: { basePrice: minPrice },
  });
}

async function getProductIdsWithAvailableStock(): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ productId: string }>>`
    SELECT DISTINCT pv.productId
    FROM ProductVariant pv
    INNER JOIN Inventory inv ON inv.variantId = pv.id
    WHERE pv.isActive = 1
      AND pv.deletedAt IS NULL
      AND (inv.onHand - inv.reserved) > 0
  `;
  return rows.map((r) => r.productId);
}

export const productsService = {
  // ───────────── Public ─────────────
  async listPublic(query: PublicListProductsQuery) {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      throw Errors.badRequest("minPrice cannot be greater than maxPrice", "INVALID_PRICE_RANGE");
    }

    let stockFilter: Prisma.ProductWhereInput = {};
    if (query.available !== undefined) {
      const inStockIds = await getProductIdsWithAvailableStock();
      stockFilter = query.available
        ? { id: { in: inStockIds } }
        : { id: { notIn: inStockIds } };
    }

    const categoryFilter: Prisma.ProductWhereInput = query.category
      ? UUID_RE.test(query.category)
        ? { categoryId: query.category }
        : { category: { slug: query.category.toLowerCase(), isActive: true, deletedAt: null } }
      : {};

    const where: Prisma.ProductWhereInput = {
      status: "ACTIVE",
      isAvailable: true,
      deletedAt: null,
      category: { isActive: true, deletedAt: null },
      ...categoryFilter,
      ...stockFilter,
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            basePrice: {
              ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
              ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { shortDescription: { contains: query.search } },
              { description: { contains: query.search } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      query.sort === "price_asc"
        ? [{ basePrice: "asc" }, { createdAt: "desc" }]
        : query.sort === "price_desc"
          ? [{ basePrice: "desc" }, { createdAt: "desc" }]
          : query.sort === "popularity"
            ? [{ soldCount: "desc" }, { createdAt: "desc" }]
            : [{ createdAt: "desc" }];

    const skip = (query.page - 1) * query.limit;

    const [total, rows] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: publicProductInclude,
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / query.limit));

    return {
      products: rows.map(toPublicProductDto),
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

  async listFeaturedPublic(limit = 8) {
    const rows = await prisma.product.findMany({
      where: {
        status: "ACTIVE",
        isAvailable: true,
        isFeatured: true,
        deletedAt: null,
        category: { isActive: true, deletedAt: null },
      },
      orderBy: [{ soldCount: "desc" }, { createdAt: "desc" }],
      take: limit,
      include: publicProductInclude,
    });

    return rows.map(toPublicProductDto);
  },

  async getPublicBySlug(slug: string) {
    const row = await prisma.product.findFirst({
      where: {
        slug,
        status: "ACTIVE",
        isAvailable: true,
        deletedAt: null,
        category: { isActive: true, deletedAt: null },
      },
      include: publicProductInclude,
    });

    if (!row) {
      throw Errors.notFound("Product not found", "PRODUCT_NOT_FOUND");
    }

    return toPublicProductDto(row);
  },

  // ───────────── Admin ─────────────
  async listAdmin(query: AdminListProductsQuery) {
    const where: Prisma.ProductWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { slug: { contains: query.search.toLowerCase() } },
              { sku: { contains: query.search } },
              { variants: { some: { sku: { contains: query.search }, deletedAt: null } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      query.sort === "updated"
        ? [{ updatedAt: "desc" }]
        : query.sort === "price_asc"
          ? [{ basePrice: "asc" }]
          : query.sort === "price_desc"
            ? [{ basePrice: "desc" }]
            : query.sort === "name"
              ? [{ name: "asc" }]
              : [{ createdAt: "desc" }];

    const skip = (query.page - 1) * query.limit;

    const [total, rows] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: adminProductInclude,
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / query.limit));

    return {
      products: rows.map(toAdminProductDto),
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

  async getAdminById(id: string) {
    const row = await prisma.product.findFirst({
      where: { id, deletedAt: null },
      include: adminProductInclude,
    });
    if (!row) throw Errors.notFound("Product not found", "PRODUCT_NOT_FOUND");
    return toAdminProductDto(row);
  },

  async create(input: CreateProductInput, actor: AuditActor) {
    const slug = input.slug ?? toSlug(input.name);
    if (!slug || slug.length < 2) {
      throw Errors.badRequest("Could not derive a valid slug from product name", "INVALID_SLUG");
    }

    // Check duplicate SKUs inside input payload
    const seenSkus = new Set<string>();
    for (const v of input.variants) {
      const normalized = v.sku.toUpperCase();
      if (seenSkus.has(normalized)) {
        throw Errors.badRequest(`Duplicate variant SKU in payload: ${v.sku}`, "DUPLICATE_VARIANT_SKU");
      }
      seenSkus.add(normalized);
    }

    const [cat, slugTaken, productSkuTaken, variantSkusTaken] = await Promise.all([
      prisma.category.findFirst({
        where: { id: input.categoryId, deletedAt: null },
        select: { id: true },
      }),
      prisma.product.findUnique({ where: { slug }, select: { id: true } }),
      input.sku ? prisma.product.findUnique({ where: { sku: input.sku }, select: { id: true } }) : null,
      prisma.productVariant.findMany({
        where: { sku: { in: input.variants.map((v) => v.sku) } },
        select: { sku: true },
      }),
    ]);

    if (!cat) throw Errors.badRequest("Category does not exist", "CATEGORY_NOT_FOUND");
    if (slugTaken) throw Errors.conflict("A product with this slug already exists", "PRODUCT_SLUG_TAKEN");
    if (productSkuTaken) throw Errors.conflict("A product with this SKU already exists", "PRODUCT_SKU_TAKEN");
    if (variantSkusTaken.length > 0) {
      throw Errors.conflict(
        `Variant SKU already in use: ${variantSkusTaken.map((v) => v.sku).join(", ")}`,
        "VARIANT_SKU_TAKEN",
      );
    }

    const activeVariantPrices = input.variants.filter((v) => v.isActive).map((v) => v.price);
    const computedBasePrice =
      input.basePrice ??
      (activeVariantPrices.length > 0
        ? Math.min(...activeVariantPrices)
        : Math.min(...input.variants.map((v) => v.price)));

    const createdId = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          name: input.name,
          slug,
          sku: input.sku ?? null,
          categoryId: input.categoryId,
          shortDescription: input.shortDescription ?? null,
          description: input.description,
          seoTitle: input.seoTitle ?? null,
          seoDescription: input.seoDescription ?? null,
          basePrice: computedBasePrice,
          status: input.status,
          isAvailable: input.isAvailable,
          isFeatured: input.isFeatured,
        },
      });

      for (const [idx, v] of input.variants.entries()) {
        const variant = await tx.productVariant.create({
          data: {
            productId: product.id,
            name: v.name,
            sku: v.sku,
            description: v.description ?? null,
            price: v.price,
            compareAtPrice: v.compareAtPrice ?? null,
            isActive: v.isActive,
            sortOrder: v.sortOrder ?? idx,
          },
        });

        const inv = await tx.inventory.create({
          data: {
            variantId: variant.id,
            onHand: v.initialStock,
            reserved: 0,
            lowStockThreshold: v.lowStockThreshold,
          },
        });

        await tx.stockMovement.create({
          data: {
            inventoryId: inv.id,
            variantId: variant.id,
            type: "INITIAL",
            quantity: v.initialStock,
            reservedDelta: 0,
            onHandBefore: 0,
            onHandAfter: v.initialStock,
            reservedBefore: 0,
            reservedAfter: 0,
            reason: "Initial stock on product creation",
            actorId: actor.actorId ?? null,
          },
        });
      }

      await recordAuditLog(tx, {
        ...actor,
        action: "product.create",
        entityType: "Product",
        entityId: product.id,
        metadata: { name: product.name, slug: product.slug, variants: input.variants.length },
      });

      return product.id;
    });

    return this.getAdminById(createdId);
  },

  async update(id: string, input: UpdateProductInput, actor: AuditActor) {
    const existing = await prisma.product.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) throw Errors.notFound("Product not found", "PRODUCT_NOT_FOUND");

    if (input.categoryId && input.categoryId !== existing.categoryId) {
      const cat = await prisma.category.findFirst({
        where: { id: input.categoryId, deletedAt: null },
        select: { id: true },
      });
      if (!cat) throw Errors.badRequest("Target category does not exist", "CATEGORY_NOT_FOUND");
    }

    if (input.slug && input.slug !== existing.slug) {
      const taken = await prisma.product.findUnique({
        where: { slug: input.slug },
        select: { id: true },
      });
      if (taken && taken.id !== id) {
        throw Errors.conflict("A product with this slug already exists", "PRODUCT_SLUG_TAKEN");
      }
    }

    if (input.sku && input.sku !== existing.sku) {
      const taken = await prisma.product.findUnique({
        where: { sku: input.sku },
        select: { id: true },
      });
      if (taken && taken.id !== id) {
        throw Errors.conflict("A product with this SKU already exists", "PRODUCT_SKU_TAKEN");
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.sku !== undefined ? { sku: input.sku } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.shortDescription !== undefined ? { shortDescription: input.shortDescription } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
          ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
          ...(input.basePrice !== undefined ? { basePrice: input.basePrice } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
          ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
        },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "product.update",
        entityType: "Product",
        entityId: id,
        metadata: { updatedFields: Object.keys(input) },
      });
    });

    return this.getAdminById(id);
  },

  async updateStatus(
    id: string,
    input: { status: "DRAFT" | "ACTIVE" | "ARCHIVED"; isAvailable?: boolean },
    actor: AuditActor,
  ) {
    const existing = await prisma.product.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw Errors.notFound("Product not found", "PRODUCT_NOT_FOUND");

    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          status: input.status,
          ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
        },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "product.status_change",
        entityType: "Product",
        entityId: id,
        metadata: { from: existing.status, to: input.status, isAvailable: input.isAvailable },
      });
    });

    return this.getAdminById(id);
  },

  async updateFeatured(id: string, isFeatured: boolean, actor: AuditActor) {
    const existing = await prisma.product.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw Errors.notFound("Product not found", "PRODUCT_NOT_FOUND");

    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: { isFeatured },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "product.featured_change",
        entityType: "Product",
        entityId: id,
        metadata: { isFeatured },
      });
    });

    return this.getAdminById(id);
  },

  async remove(id: string, actor: AuditActor): Promise<void> {
    const existing = await prisma.product.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw Errors.notFound("Product not found", "PRODUCT_NOT_FOUND");

    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          status: "ARCHIVED",
          isAvailable: false,
          isFeatured: false,
        },
      });

      await tx.productVariant.updateMany({
        where: { productId: id, deletedAt: null },
        data: { isActive: false },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "product.delete",
        entityType: "Product",
        entityId: id,
        metadata: { slug: existing.slug },
      });
    });
  },

  // ───────────── Product Variants (Admin) ─────────────
  async addVariant(productId: string, input: CreateVariantInput, actor: AuditActor) {
    const product = await prisma.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true },
    });
    if (!product) throw Errors.notFound("Product not found", "PRODUCT_NOT_FOUND");

    const skuTaken = await prisma.productVariant.findUnique({
      where: { sku: input.sku },
      select: { id: true },
    });
    if (skuTaken) throw Errors.conflict("Variant SKU is already in use", "VARIANT_SKU_TAKEN");

    await prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.create({
        data: {
          productId,
          name: input.name,
          sku: input.sku,
          description: input.description ?? null,
          price: input.price,
          compareAtPrice: input.compareAtPrice ?? null,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        },
      });

      const inv = await tx.inventory.create({
        data: {
          variantId: variant.id,
          onHand: input.initialStock,
          reserved: 0,
          lowStockThreshold: input.lowStockThreshold,
        },
      });

      await tx.stockMovement.create({
        data: {
          inventoryId: inv.id,
          variantId: variant.id,
          type: "INITIAL",
          quantity: input.initialStock,
          reservedDelta: 0,
          onHandBefore: 0,
          onHandAfter: input.initialStock,
          reservedBefore: 0,
          reservedAfter: 0,
          reason: "Initial stock on variant creation",
          actorId: actor.actorId ?? null,
        },
      });

      await syncProductBasePrice(tx, productId);

      await recordAuditLog(tx, {
        ...actor,
        action: "product.variant_create",
        entityType: "ProductVariant",
        entityId: variant.id,
        metadata: { productId, sku: variant.sku, price: input.price },
      });
    });

    return this.getAdminById(productId);
  },

  async updateVariant(
    productId: string,
    variantId: string,
    input: UpdateVariantInput,
    actor: AuditActor,
  ) {
    const variant = await prisma.productVariant.findFirst({
      where: { id: variantId, productId, deletedAt: null },
    });
    if (!variant) throw Errors.notFound("Product variant not found", "VARIANT_NOT_FOUND");

    if (input.sku && input.sku !== variant.sku) {
      const skuTaken = await prisma.productVariant.findUnique({
        where: { sku: input.sku },
        select: { id: true },
      });
      if (skuTaken && skuTaken.id !== variantId) {
        throw Errors.conflict("Variant SKU is already in use", "VARIANT_SKU_TAKEN");
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.productVariant.update({
        where: { id: variantId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.sku !== undefined ? { sku: input.sku } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.price !== undefined ? { price: input.price } : {}),
          ...(input.compareAtPrice !== undefined ? { compareAtPrice: input.compareAtPrice } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        },
      });

      await syncProductBasePrice(tx, productId);

      await recordAuditLog(tx, {
        ...actor,
        action: "product.variant_update",
        entityType: "ProductVariant",
        entityId: variantId,
        metadata: { productId, updatedFields: Object.keys(input) },
      });
    });

    return this.getAdminById(productId);
  },

  async removeVariant(productId: string, variantId: string, actor: AuditActor) {
    const variant = await prisma.productVariant.findFirst({
      where: { id: variantId, productId, deletedAt: null },
      include: { inventory: true },
    });
    if (!variant) throw Errors.notFound("Product variant not found", "VARIANT_NOT_FOUND");

    if ((variant.inventory?.reserved ?? 0) > 0) {
      throw Errors.conflict(
        "Cannot delete a variant that currently has reserved stock for pending orders",
        "VARIANT_HAS_RESERVED_STOCK",
      );
    }

    const remainingCount = await prisma.productVariant.count({
      where: { productId, deletedAt: null, id: { not: variantId } },
    });
    if (remainingCount === 0) {
      throw Errors.badRequest(
        "A product must retain at least one variant",
        "LAST_VARIANT_CANNOT_BE_DELETED",
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.productVariant.update({
        where: { id: variantId },
        data: { deletedAt: new Date(), isActive: false },
      });

      await syncProductBasePrice(tx, productId);

      await recordAuditLog(tx, {
        ...actor,
        action: "product.variant_delete",
        entityType: "ProductVariant",
        entityId: variantId,
        metadata: { productId, sku: variant.sku },
      });
    });

    return this.getAdminById(productId);
  },
};
