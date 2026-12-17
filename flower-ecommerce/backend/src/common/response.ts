import type { Response } from "express";

export interface ApiMeta {
  [key: string]: unknown;
}

/** Success envelope: { success: true, data, meta?, requestId } */
export function sendSuccess<T>(res: Response, data: T, status = 200, meta?: ApiMeta) {
  return res.status(status).json({
    success: true,
    data,
    ...(meta ? { meta } : {}),
    requestId: res.req.id,
  });
}

/** Error envelope: { success: false, error: { code, message, details? }, requestId } */
export function sendError(res: Response, status: number, code: string, message: string, details?: unknown) {
  return res.status(status).json({
    success: false,
    error: { code, message, ...(details !== undefined ? { details } : {}) },
    requestId: res.req.id,
  });
}
