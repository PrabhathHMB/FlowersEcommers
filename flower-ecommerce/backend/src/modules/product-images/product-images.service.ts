import type { ProductImage } from "@prisma/client";
import { prisma } from "../../database/prisma";
import { Errors } from "../../common/errors";
import { recordAuditLog, type AuditEntryInput } from "../../common/audit";
import { cloudinaryService } from "./cloudinary.service";
import type {
  RegisterProductImageInput,
  ReorderProductImagesInput,
  SignImageUploadInput,
  UpdateProductImageInput,
  UploadProductImageFields,
} from "./product-images.schemas";

type AuditActor = Pick<AuditEntryInput, "actorId" | "ipAddress" | "userAgent">;

export function toProductImageDto(img: ProductImage) {
  return {
    id: img.id,
    productId: img.productId,
    url: img.url,
    publicId: img.publicId,
    alt: img.alt,
    sortOrder: img.sortOrder,
    isPrimary: img.isPrimary,
    createdAt: img.createdAt.toISOString(),
  };
}

async function assertActiveProduct(productId: string) {
  const product = await prisma.product.findFirst({
    where: { id: productId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!product) throw Errors.notFound("Product not found", "PRODUCT_NOT_FOUND");
  return product;
}

export const productImagesService = {
  signUpload(input: SignImageUploadInput) {
    return cloudinaryService.generateSignedUploadParams({
      subFolder: input.folder,
      publicId: input.publicId,
    });
  },

  async listByProduct(productId: string) {
    await assertActiveProduct(productId);
    const images = await prisma.productImage.findMany({
      where: { productId },
      orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
    });
    return images.map(toProductImageDto);
  },

  async uploadForProduct(
    productId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string },
    fields: UploadProductImageFields,
    actor: AuditActor,
  ) {
    const product = await assertActiveProduct(productId);

    const uploaded = await cloudinaryService.uploadImageBuffer({
      buffer: file.buffer,
      declaredMimeType: file.mimetype,
      subFolder: `products/${productId}`,
      filename: file.originalname,
    });

    return this.registerForProduct(
      productId,
      {
        url: uploaded.secureUrl,
        publicId: uploaded.publicId,
        alt: fields.alt ?? product.name,
        sortOrder: fields.sortOrder,
        isPrimary: fields.isPrimary,
      },
      actor,
      "product_image.upload",
    );
  },

  async registerForProduct(
    productId: string,
    input: RegisterProductImageInput,
    actor: AuditActor,
    auditAction = "product_image.register",
  ) {
    const product = await assertActiveProduct(productId);

    const created = await prisma.$transaction(async (tx) => {
      const existingCount = await tx.productImage.count({ where: { productId } });
      const shouldBePrimary = input.isPrimary === true || existingCount === 0;
      const sortOrder = input.sortOrder ?? existingCount;

      if (shouldBePrimary) {
        await tx.productImage.updateMany({
          where: { productId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      const row = await tx.productImage.create({
        data: {
          productId,
          url: input.url,
          publicId: input.publicId ?? null,
          alt: input.alt ?? product.name,
          sortOrder,
          isPrimary: shouldBePrimary,
        },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: auditAction,
        entityType: "ProductImage",
        entityId: row.id,
        metadata: { productId, publicId: row.publicId, isPrimary: row.isPrimary },
      });

      return row;
    });

    return toProductImageDto(created);
  },

  async updateMetadata(
    productId: string,
    imageId: string,
    input: UpdateProductImageInput,
    actor: AuditActor,
  ) {
    await assertActiveProduct(productId);
    const existing = await prisma.productImage.findFirst({
      where: { id: imageId, productId },
    });
    if (!existing) throw Errors.notFound("Product image not found", "IMAGE_NOT_FOUND");

    const updated = await prisma.$transaction(async (tx) => {
      if (input.isPrimary === true) {
        await tx.productImage.updateMany({
          where: { productId, isPrimary: true, id: { not: imageId } },
          data: { isPrimary: false },
        });
      }

      const row = await tx.productImage.update({
        where: { id: imageId },
        data: {
          ...(input.alt !== undefined ? { alt: input.alt } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
        },
      });

      // Ensure product retains a primary image if admin unset isPrimary
      if (input.isPrimary === false && existing.isPrimary) {
        const fallback = await tx.productImage.findFirst({
          where: { productId, id: { not: imageId } },
          orderBy: { sortOrder: "asc" },
        });
        if (fallback) {
          await tx.productImage.update({
            where: { id: fallback.id },
            data: { isPrimary: true },
          });
        }
      }

      await recordAuditLog(tx, {
        ...actor,
        action: "product_image.update",
        entityType: "ProductImage",
        entityId: imageId,
        metadata: { productId, updatedFields: Object.keys(input) },
      });

      return row;
    });

    return toProductImageDto(updated);
  },

  async setPrimary(productId: string, imageId: string, actor: AuditActor) {
    await assertActiveProduct(productId);
    const existing = await prisma.productImage.findFirst({
      where: { id: imageId, productId },
    });
    if (!existing) throw Errors.notFound("Product image not found", "IMAGE_NOT_FOUND");

    const updated = await prisma.$transaction(async (tx) => {
      await tx.productImage.updateMany({
        where: { productId, isPrimary: true, id: { not: imageId } },
        data: { isPrimary: false },
      });

      const row = await tx.productImage.update({
        where: { id: imageId },
        data: { isPrimary: true },
      });

      await recordAuditLog(tx, {
        ...actor,
        action: "product_image.set_primary",
        entityType: "ProductImage",
        entityId: imageId,
        metadata: { productId },
      });

      return row;
    });

    return toProductImageDto(updated);
  },

  async reorder(productId: string, input: ReorderProductImagesInput, actor: AuditActor) {
    await assertActiveProduct(productId);

    const existingIds = new Set(
      (
        await prisma.productImage.findMany({
          where: { productId },
          select: { id: true },
        })
      ).map((r) => r.id),
    );

    for (const item of input.items) {
      if (!existingIds.has(item.id)) {
        throw Errors.badRequest(
          `Image ${item.id} does not belong to product ${productId}`,
          "INVALID_IMAGE_ID",
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      for (const item of input.items) {
        await tx.productImage.update({
          where: { id: item.id },
          data: { sortOrder: item.sortOrder },
        });
      }

      await recordAuditLog(tx, {
        ...actor,
        action: "product_image.reorder",
        entityType: "Product",
        entityId: productId,
        metadata: { count: input.items.length },
      });
    });

    return this.listByProduct(productId);
  },

  async remove(productId: string, imageId: string, actor: AuditActor): Promise<void> {
    await assertActiveProduct(productId);
    const existing = await prisma.productImage.findFirst({
      where: { id: imageId, productId },
    });
    if (!existing) throw Errors.notFound("Product image not found", "IMAGE_NOT_FOUND");

    await prisma.$transaction(async (tx) => {
      await tx.productImage.delete({ where: { id: imageId } });

      if (existing.isPrimary) {
        const nextPrimary = await tx.productImage.findFirst({
          where: { productId },
          orderBy: { sortOrder: "asc" },
        });
        if (nextPrimary) {
          await tx.productImage.update({
            where: { id: nextPrimary.id },
            data: { isPrimary: true },
          });
        }
      }

      await recordAuditLog(tx, {
        ...actor,
        action: "product_image.delete",
        entityType: "ProductImage",
        entityId: imageId,
        metadata: { productId, publicId: existing.publicId },
      });
    });

    await cloudinaryService.deleteImage(existing.publicId);
  },
};
