import multer from "multer";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../config/env";
import { ALLOWED_IMAGE_MIMES, type AllowedImageMime } from "../common/image-validation";
import { Errors } from "../common/errors";

const baseMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.UPLOAD_MAX_IMAGE_BYTES,
    files: 6,
  },
  fileFilter: (_req, file, cb) => {
    const mime = file.mimetype.toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.includes(mime as AllowedImageMime)) {
      return cb(
        Errors.badRequest(
          "Unsupported image MIME type. Only JPEG, PNG, and WebP are permitted.",
          "INVALID_IMAGE_TYPE",
        ),
      );
    }
    cb(null, true);
  },
});

function wrapMulter(mw: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    mw(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(
            Errors.badRequest(
              `Image exceeds maximum allowed size of ${Math.round(
                env.UPLOAD_MAX_IMAGE_BYTES / (1024 * 1024),
              )}MB`,
              "IMAGE_TOO_LARGE",
            ),
          );
        }
        return next(Errors.badRequest(err.message, "UPLOAD_ERROR"));
      }
      return next(err);
    });
  };
}

export const singleImageUpload = (fieldName = "image"): RequestHandler =>
  wrapMulter(baseMulter.single(fieldName));
