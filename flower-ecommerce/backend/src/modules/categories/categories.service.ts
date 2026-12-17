import type { Category } from "@prisma/client";
import { prisma } from "../../database/prisma";
import { Errors } from "../../common/errors";
import { toSlug } from "../../common/slug";
import { recordAuditLog, type AuditEntryInput } from "../../common/audit";
import { cloudinaryService } from "../product-images/cloudinary.service";
import type {
  AdminListCategoriesQuery,
  CreateCategoryInput,
  DeleteCategoryQuery,
  ReorderCategoriesInput,
  UpdateCategoryInput,
} from "./categories.schemas";

export type AuditActor = Pick<AuditEntryInput, "actorId" | "ipAddress" | "userAgent">;

export interface PublicCategoryDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  productCount: number;
}

export interface AdminCategoryDto extends PublicCategoryDto {
  imagePublicId: string | null;
  isActive: boolean;
  totalProductCount: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function toPublicCategoryDto(cat: Category, activeProductCount: number): PublicCategoryDto {
  return {
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    description: cat.description,
    imageUrl: cat.imageUrl,
    sortOrder: cat.sortOrder,
    productCount: activeProductCount,
  };
}

function toAdminCategoryDto(
  cat: Category,
  activeProductCount: number,
  totalProductCount: number,
): AdminCategoryDto {
  return {
    ...toPublicCategoryDto(cat, activeProductCount),
    imagePublicId: cat.imagePublicId,
    isActive: cat.isActive,
    totalProductCount,
    deletedAt: cat.deletedAt ? cat.deletedAt.toISOString() : null,
    createdAt: cat.createdAt.toISOString(),
    updatedAt: cat.updatedAt.toISOString(),
  };
}

export const categoriesService = {
  // ───────────── Public ─────────────
  async listPublic(): Promise<PublicCategoryDto[]> {
    const categories = await prisma.category.findMany({
      where: { isActive: true, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        _count: {
          select: {
            products: {
              where: { status: "ACTIVE", isAvailable: true, deletedAt: null },
            },
          },
        },
      },
    });

    return categories.map((c) => toPublicCategoryDto(c, c._count.products));
  },

  async getPublicBySlug(slug: string): Promise<PublicCategoryDto> {
    const category = await prisma.category.findFirst({
      where: { slug, isActive: true, deletedAt: null },
      include: {
        _count: {
          select: {
            products: {
              where: { status: "ACTIVE", isAvailable: true, deletedAt: null },
            },
          },
        },
      },
    });

    if (!category) {
      throw Errors.notFound("Category not found", "CATEGORY_NOT_FOUND");
    }

    return toPublicCategoryDto(category, category._count.products);
  },

  // ───────────── Admin ─────────────
  async listAdmin(query: AdminListCategoriesQuery): Promise<AdminCategoryDto[]> {
    const categories = await prisma.category.findMany({
      where: {
        ...(query.includeDeleted ? {} : { deletedAt: null }),
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search } },
                { slug: { contains: query.search.toLowerCase() } },
              ],
            }
          : {}),
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        products: {
          where: { deletedAt: null },
          select: { status: true, isAvailable: true },
        },
      },
    });

    return categories.map((c) => {
      const activeCount = c.products.filter(
        (p) => p.status === "ACTIVE" && p.isAvailable,
      ).length;
      return toAdminCategoryDto(c, activeCount, c.products.length);
    });
  },

  async getAdminById(id: string): Promise<AdminCategoryDto> {
    const c = await prisma.category.findFirst({
      where: { id, deletedAt: null },
      include: {
        products: {
          where: { deletedAt: null },
          select: { status: true, isAvailable: true },
        },
      },
    });
    if (!c) throw Errors.notFound("Category not found", "CATEGORY_NOT_FOUND");

    const activeCount = c.products.filter(
      (p) => p.status === "ACTIVE" && p.isAvailable,
    ).length;
    return toAdminCategoryDto(c, activeCount, c.products.length);
  },

  async create(input: CreateCategoryInput, actor: AuditActor): Promise<AdminCategoryDto> {
    const slug = input.slug ?? toSlug(input.name);
    if (!slug || slug.length < 2) {
      throw Errors.badRequest("Could not derive a valid slug from category name", "INVALID_SLUG");
    }

    const existing = await prisma.category.findUnique({ where: { slug }, select: { id: true } });
    if (existing) {
      throw Errors.conflict("A category with this slug already exists", "CATEGORY_SLUG_TAKEN");
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.category.create({
        data: {
          name: input.name,
          slug,
          description: input.description ?? null,
          imageUrl: input.imageUrl ?? null,
          imagePublicId: input.imagePublicId ?? null,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "category.create",
        entityType: "Category",
        entityId: row.id,
        metadata: { name: row.name, slug: row.slug },
      });

      return row;
    });

    return toAdminCategoryDto(created, 0, 0);
  },

  async update(
    id: string,
    input: UpdateCategoryInput,
    actor: AuditActor,
  ): Promise<AdminCategoryDto> {
    const existing = await prisma.category.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) throw Errors.notFound("Category not found", "CATEGORY_NOT_FOUND");

    if (input.slug && input.slug !== existing.slug) {
      const taken = await prisma.category.findUnique({
        where: { slug: input.slug },
        select: { id: true },
      });
      if (taken && taken.id !== id) {
        throw Errors.conflict("A category with this slug already exists", "CATEGORY_SLUG_TAKEN");
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.category.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
          ...(input.imagePublicId !== undefined ? { imagePublicId: input.imagePublicId } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "category.update",
        entityType: "Category",
        entityId: id,
        metadata: { updatedFields: Object.keys(input) },
      });
    });

    return this.getAdminById(id);
  },

  async uploadImage(
    id: string,
    file: { buffer: Buffer; mimetype: string; originalname: string },
    actor: AuditActor,
  ): Promise<AdminCategoryDto> {
    const existing = await prisma.category.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) throw Errors.notFound("Category not found", "CATEGORY_NOT_FOUND");

    const uploaded = await cloudinaryService.uploadImageBuffer({
      buffer: file.buffer,
      declaredMimeType: file.mimetype,
      subFolder: "categories",
      filename: file.originalname,
    });

    await prisma.$transaction(async (tx) => {
      await tx.category.update({
        where: { id },
        data: {
          imageUrl: uploaded.secureUrl,
          imagePublicId: uploaded.publicId,
        },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "category.upload_image",
        entityType: "Category",
        entityId: id,
        metadata: { publicId: uploaded.publicId },
      });
    });

    if (existing.imagePublicId && existing.imagePublicId !== uploaded.publicId) {
      await cloudinaryService.deleteImage(existing.imagePublicId);
    }

    return this.getAdminById(id);
  },

  async reorder(input: ReorderCategoriesInput, actor: AuditActor): Promise<AdminCategoryDto[]> {
    await prisma.$transaction(async (tx) => {
      for (const item of input.items) {
        await tx.category.updateMany({
          where: { id: item.id, deletedAt: null },
          data: { sortOrder: item.sortOrder },
        });
      }

      await recordAuditLog(tx, {
        ...actor,
        action: "category.reorder",
        entityType: "Category",
        metadata: { count: input.items.length },
      });
    });

    return this.listAdmin({});
  },

  async remove(
    id: string,
    query: DeleteCategoryQuery,
    actor: AuditActor,
  ): Promise<{ reassignedProducts: number }> {
    const existing = await prisma.category.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) throw Errors.notFound("Category not found", "CATEGORY_NOT_FOUND");

    if (query.reassignToCategoryId === id) {
      throw Errors.badRequest(
        "Cannot reassign products to the same category being deleted",
        "INVALID_REASSIGN_TARGET",
      );
    }

    return prisma.$transaction(async (tx) => {
      let reassignedProducts = 0;

      if (query.reassignToCategoryId) {
        const target = await tx.category.findFirst({
          where: { id: query.reassignToCategoryId, deletedAt: null },
          select: { id: true },
        });
        if (!target) {
          throw Errors.badRequest("Target category for reassignment not found", "CATEGORY_NOT_FOUND");
        }

        const moved = await tx.product.updateMany({
          where: { categoryId: id, deletedAt: null },
          data: { categoryId: target.id },
        });
        reassignedProducts = moved.count;
      } else {
        // Block deletion if any non-deleted, non-archived products still depend on this category
        const dependentCount = await tx.product.count({
          where: {
            categoryId: id,
            deletedAt: null,
            status: { not: "ARCHIVED" },
          },
        });

        if (dependentCount > 0) {
          throw Errors.conflict(
            `Cannot delete category while ${dependentCount} active/draft product(s) depend on it. Reassign or archive those products first.`,
            "CATEGORY_HAS_PRODUCTS",
          );
        }
      }

      await tx.category.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "category.delete",
        entityType: "Category",
        entityId: id,
        metadata: {
          slug: existing.slug,
          reassignedTo: query.reassignToCategoryId ?? null,
          reassignedProducts,
        },
      });

      return { reassignedProducts };
    });
  },
};
