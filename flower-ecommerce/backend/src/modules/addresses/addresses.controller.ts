import type { Request, Response } from "express";
import { sendSuccess } from "../../common/response";
import { addressesService } from "./addresses.service";
import type { ListAddressesQuery } from "./addresses.schemas";

export const addressesController = {
  async list(req: Request, res: Response) {
    const addresses = await addressesService.list(
      req.user!.id,
      req.query as unknown as ListAddressesQuery,
    );
    return sendSuccess(res, { addresses });
  },

  async getById(req: Request, res: Response) {
    const address = await addressesService.getById(req.user!.id, req.params.id as string);
    return sendSuccess(res, { address });
  },

  async create(req: Request, res: Response) {
    const address = await addressesService.create(req.user!.id, req.body);
    return sendSuccess(res, { address }, 201);
  },

  async update(req: Request, res: Response) {
    const address = await addressesService.update(
      req.user!.id,
      req.params.id as string,
      req.body,
    );
    return sendSuccess(res, { address });
  },

  async setDefault(req: Request, res: Response) {
    const address = await addressesService.setDefault(req.user!.id, req.params.id as string);
    return sendSuccess(res, { address });
  },

  async remove(req: Request, res: Response) {
    await addressesService.remove(req.user!.id, req.params.id as string);
    return sendSuccess(res, { message: "Address deleted successfully" });
  },
};
