import type { Request, Response } from "express";
import { sendSuccess } from "../../common/response";
import { Errors } from "../../common/errors";
import { auditContextFromRequest } from "../../common/audit";
import { categoriesService } from "./categories.service";
import type {
  AdminListCategoriesQuery,
  DeleteCategoryQuery,
} from "./categories.schemas";

export const categoriesController = {
  // Public
  async listPublic(_req: Request, res: Response) {
    const categories = await categoriesService.listPublic();
    return sendSuccess(res, { categories });
  },

  async getPublicBySlug(req: Request, res: Response) {
    const category = await categoriesService.getPublicBySlug(req.params.slug as string);
    return sendSuccess(res, { category });
  },

  // Admin
  async listAdmin(req: Request, res: Response) {
    const categories = await categoriesService.listAdmin(
      req.query as unknown as AdminListCategoriesQuery,
    );
    return sendSuccess(res, { categories });
  },

  async getAdminById(req: Request, res: Response) {
    const category = await categoriesService.getAdminById(req.params.id as string);
    return sendSuccess(res, { category });
  },

  async create(req: Request, res: Response) {
    const category = await categoriesService.create(req.body, auditContextFromRequest(req));
    return sendSuccess(res, { category }, 201);
  },

  async update(req: Request, res: Response) {
    const category = await categoriesService.update(
      req.params.id as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { category });
  },

  async uploadImage(req: Request, res: Response) {
    if (!req.file) {
      throw Errors.badRequest("Image file is required under field 'image'", "MISSING_IMAGE_FILE");
    }
    const category = await categoriesService.uploadImage(
      req.params.id as string,
      req.file,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { category });
  },

  async reorder(req: Request, res: Response) {
    const categories = await categoriesService.reorder(req.body, auditContextFromRequest(req));
    return sendSuccess(res, { categories });
  },

  async remove(req: Request, res: Response) {
    const result = await categoriesService.remove(
      req.params.id as string,
      req.query as unknown as DeleteCategoryQuery,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, {
      message: "Category archived successfully",
      ...result,
    });
  },
};
