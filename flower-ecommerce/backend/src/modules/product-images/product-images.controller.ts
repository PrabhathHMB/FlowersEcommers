import type { Request, Response } from "express";
import { sendSuccess } from "../../common/response";
import { Errors } from "../../common/errors";
import { auditContextFromRequest } from "../../common/audit";
import { cloudinaryService } from "./cloudinary.service";
import { productImagesService } from "./product-images.service";
import { uploadProductImageFieldsSchema } from "./product-images.schemas";

export const productImagesController = {
  async status(_req: Request, res: Response) {
    return sendSuccess(res, {
      configured: cloudinaryService.isConfigured(),
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
    });
  },

  async signUpload(req: Request, res: Response) {
    const signed = productImagesService.signUpload(req.body);
    return sendSuccess(res, { signed });
  },

  async listByProduct(req: Request, res: Response) {
    const images = await productImagesService.listByProduct(req.params.productId as string);
    return sendSuccess(res, { images });
  },

  async upload(req: Request, res: Response) {
    if (!req.file) {
      throw Errors.badRequest("Image file is required under field 'image'", "MISSING_IMAGE_FILE");
    }

    const parsedFields = uploadProductImageFieldsSchema.safeParse(req.body ?? {});
    if (!parsedFields.success) {
      throw Errors.badRequest(
        "Invalid image metadata",
        "VALIDATION_ERROR",
        parsedFields.error.flatten().fieldErrors,
      );
    }

    const image = await productImagesService.uploadForProduct(
      req.params.productId as string,
      req.file,
      parsedFields.data,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { image }, 201);
  },

  async register(req: Request, res: Response) {
    const image = await productImagesService.registerForProduct(
      req.params.productId as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { image }, 201);
  },

  async updateMetadata(req: Request, res: Response) {
    const image = await productImagesService.updateMetadata(
      req.params.productId as string,
      req.params.imageId as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { image });
  },

  async setPrimary(req: Request, res: Response) {
    const image = await productImagesService.setPrimary(
      req.params.productId as string,
      req.params.imageId as string,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { image });
  },

  async reorder(req: Request, res: Response) {
    const images = await productImagesService.reorder(
      req.params.productId as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { images });
  },

  async remove(req: Request, res: Response) {
    await productImagesService.remove(
      req.params.productId as string,
      req.params.imageId as string,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { message: "Product image deleted successfully" });
  },
};
