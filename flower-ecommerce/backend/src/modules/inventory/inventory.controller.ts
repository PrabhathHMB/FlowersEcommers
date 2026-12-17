import type { Request, Response } from "express";
import { sendSuccess } from "../../common/response";
import { auditContextFromRequest } from "../../common/audit";
import { inventoryService } from "./inventory.service";
import type { ListInventoryQuery, ListMovementsQuery } from "./inventory.schemas";

export const inventoryController = {
  async list(req: Request, res: Response) {
    const result = await inventoryService.list(req.query as unknown as ListInventoryQuery);
    return sendSuccess(res, { items: result.items }, 200, {
      pagination: result.pagination,
    });
  },

  async lowStockAlerts(_req: Request, res: Response) {
    const alerts = await inventoryService.listLowStockAlerts();
    return sendSuccess(res, { alerts, count: alerts.length });
  },

  async listMovements(req: Request, res: Response) {
    const result = await inventoryService.listMovements(
      req.query as unknown as ListMovementsQuery,
    );
    return sendSuccess(res, { movements: result.movements }, 200, {
      pagination: result.pagination,
    });
  },

  async listVariantMovements(req: Request, res: Response) {
    const baseQuery = req.query as unknown as ListMovementsQuery;
    const result = await inventoryService.listMovements({
      ...baseQuery,
      variantId: req.params.variantId as string,
    });
    return sendSuccess(res, { movements: result.movements }, 200, {
      pagination: result.pagination,
    });
  },

  async getByVariantId(req: Request, res: Response) {
    const data = await inventoryService.getByVariantId(req.params.variantId as string);
    return sendSuccess(res, data);
  },

  async setStock(req: Request, res: Response) {
    const data = await inventoryService.setStock(
      req.params.variantId as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, data);
  },

  async adjustStock(req: Request, res: Response) {
    const data = await inventoryService.adjustStock(
      req.params.variantId as string,
      req.body,
      auditContextFromRequest(req),
    );
    return sendSuccess(res, data);
  },
};
