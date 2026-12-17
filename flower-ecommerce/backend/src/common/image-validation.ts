import { env } from "../config/env";
import { Errors } from "./errors";

export const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIMES)[number];

/**
 * Inspects actual magic bytes of an image buffer to detect true format.
 * Never trusts client-supplied filename or Content-Type header alone.
 */
export function detectImageMimeFromBuffer(buf: Buffer): AllowedImageMime | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" [4 bytes length] "WEBP"
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function validateUploadedImage(params: {
  buffer: Buffer;
  declaredMimeType?: string;
  maxBytes?: number;
}): { mimeType: AllowedImageMime; sizeBytes: number } {
  const maxBytes = params.maxBytes ?? env.UPLOAD_MAX_IMAGE_BYTES;

  if (!params.buffer || params.buffer.length === 0) {
    throw Errors.badRequest("Image file is empty", "EMPTY_IMAGE_FILE");
  }

  if (params.buffer.length > maxBytes) {
    throw Errors.badRequest(
      `Image exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))}MB`,
      "IMAGE_TOO_LARGE",
    );
  }

  const declared = params.declaredMimeType?.toLowerCase().trim();
  if (declared && !ALLOWED_IMAGE_MIMES.includes(declared as AllowedImageMime)) {
    throw Errors.badRequest(
      "Unsupported image MIME type. Only JPEG, PNG, and WebP are permitted.",
      "INVALID_IMAGE_TYPE",
    );
  }

  const detected = detectImageMimeFromBuffer(params.buffer);
  if (!detected) {
    throw Errors.badRequest(
      "File content is not a valid JPEG, PNG, or WebP image.",
      "INVALID_IMAGE_CONTENT",
    );
  }

  if (declared && declared !== detected) {
    throw Errors.badRequest(
      `Declared MIME type (${declared}) does not match actual image content (${detected}).`,
      "IMAGE_MIME_MISMATCH",
    );
  }

  return { mimeType: detected, sizeBytes: params.buffer.length };
}
