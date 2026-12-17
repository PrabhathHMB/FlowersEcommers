import type { Request, Response } from "express";
import { sendSuccess } from "../../common/response";
import { auditContextFromRequest } from "../../common/audit";
import { productsService } from "./products.service";
import type {
  AdminListProductsQuery,
  PublicListProductsQuery,
} from "./products.schemas";

export const productsController = {
  // Public
  async listPublic(req: Request, res: Response) {
    const result = await productsService.listPublic(
      req.query as unknown as PublicListProductsQuery,
    );
    return sendSuccess(res, { products: result.products }, 200, {
      pagination: result.pagination,
    });
  },

  async listFeaturedPublic(req: Request, res: Response) {
    const { limit } = req.query as unknown as { limit: number };
    const products = await productsService.listFeaturedPublic(limit);
    return sendSuccess(res, { products });
  },

  async getPublicBySlug(req: Request, res: Response) {
    const product = await productsService.getPublicBySlug(req.params.slug as string);
    return sendSuccess(res, { product });
  },

  // Admin
  async listAdmin(req: Request, res: Response) {
    const result = await productsService.listAdmin(
      req.query as unknown as AdminListProductsQuery,
    );
    return sendSuccess(res, { products: result.products }, 200, {
      pagination: result.pagination,
    });
  },

  async getAdminById(req: Request, res: Response) {
    const product = await productsService.getAdminById(req.params.id as string);
    return sendSuccess(res, { product });
  },

  async create(req: Request, res: Response) {
    const product = await productsService.create(req.body, auditContextFromRequest(req));
    return sendSuccess(res, { product }, 201);
  },

  async update(req: Request, res: Response) {
    const product = await productsService.update(
      req.params.id as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { product });
  },

  async updateStatus(req: Request, res: Response) {
    const product = await productsService.updateStatus(
      req.params.id as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { product });
  },

  async updateFeatured(req: Request, res: Response) {
    const product = await productsService.updateFeatured(
      req.params.id as string,
      req.body.isFeatured,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { product });
  },

  async remove(req: Request, res: Response) {
    await productsService.remove(req.params.id as string, auditContextFromRequest(req));
    return sendSuccess(res, { message: "Product archived successfully" });
  },

  // Variants
  async addVariant(req: Request, res: Response) {
    const product = await productsService.addVariant(
      req.params.productId as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { product }, 201);
  },

  async updateVariant(req: Request, res: Response) {
    const product = await productsService.updateVariant(
      req.params.productId as string,
      req.params.variantId as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { product });
  },

  async removeVariant(req: Request, res: Response) {
    const product = await productsService.removeVariant(
      req.params.productId as string,
      req.params.variantId as string,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, { product });
  },
};
