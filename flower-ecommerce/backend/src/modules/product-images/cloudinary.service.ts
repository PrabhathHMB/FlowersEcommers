import crypto from "node:crypto";
import { env } from "../../config/env";
import { AppError, Errors } from "../../common/errors";
import { logger } from "../../common/logger";
import {
  validateUploadedImage,
  type AllowedImageMime,
} from "../../common/image-validation";

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  format: string;
  bytes: number;
  width?: number;
  height?: number;
}

export interface CloudinarySignedParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  publicId?: string;
  signature: string;
  uploadUrl: string;
  allowedFormats: readonly string[];
  maxBytes: number;
}

export interface CloudinaryTransport {
  uploadBuffer(params: {
    buffer: Buffer;
    mimeType: AllowedImageMime;
    folder: string;
    publicId?: string;
    filename?: string;
  }): Promise<CloudinaryUploadResult>;
  destroy(publicId: string): Promise<void>;
  getCredentials(): { cloudName: string; apiKey: string; apiSecret: string } | null;
}

/**
 * Official Cloudinary parameter signature:
 * Sort non-empty signed parameters alphabetically ("k=v" joined by "&"), append apiSecret, SHA-1 hex.
 */
export function signCloudinaryParameters(
  params: Record<string, string | number | undefined>,
  apiSecret: string,
): string {
  const serialized = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");

  return crypto
    .createHash("sha1")
    .update(`${serialized}${apiSecret}`)
    .digest("hex");
}

const liveTransport: CloudinaryTransport = {
  getCredentials() {
    const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = env.CLOUDINARY_API_SECRET?.trim();
    if (!cloudName || !apiKey || !apiSecret) return null;
    return { cloudName, apiKey, apiSecret };
  },

  async uploadBuffer({ buffer, mimeType, folder, publicId, filename }) {
    const creds = this.getCredentials();
    if (!creds) {
      throw new AppError(
        503,
        "CLOUDINARY_NOT_CONFIGURED",
        "Cloudinary credentials are not configured on the server.",
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signable: Record<string, string | number | undefined> = {
      folder,
      public_id: publicId,
      timestamp,
    };
    const signature = signCloudinaryParameters(signable, creds.apiSecret);

    const form = new FormData();
    const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
    form.append("file", blob, filename || "upload");
    form.append("api_key", creds.apiKey);
    form.append("timestamp", String(timestamp));
    form.append("folder", folder);
    if (publicId) form.append("public_id", publicId);
    form.append("signature", signature);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/upload`,
      { method: "POST", body: form },
    );

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      logger.error({ status: res.status, body: text }, "cloudinary_upload_failed");
      throw Errors.badRequest("Failed to upload image to Cloudinary", "CLOUDINARY_UPLOAD_FAILED");
    }

    const data = (await res.json()) as {
      secure_url: string;
      public_id: string;
      format: string;
      bytes: number;
      width?: number;
      height?: number;
    };

    return {
      secureUrl: data.secure_url,
      publicId: data.public_id,
      format: data.format,
      bytes: data.bytes,
      width: data.width,
      height: data.height,
    };
  },

  async destroy(publicId: string) {
    const creds = this.getCredentials();
    if (!creds || !publicId) return;

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParameters(
      { public_id: publicId, timestamp },
      creds.apiSecret,
    );

    const body = new URLSearchParams({
      public_id: publicId,
      api_key: creds.apiKey,
      timestamp: String(timestamp),
      signature,
    });

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/destroy`,
      { method: "POST", body },
    );

    if (!res.ok) {
      logger.warn({ publicId, status: res.status }, "cloudinary_destroy_non_200");
    }
  },
};

let activeTransport: CloudinaryTransport = liveTransport;

/** Test hook to swap Cloudinary transport without inventing live credentials. */
export function setCloudinaryTransport(transport: CloudinaryTransport | null) {
  activeTransport = transport ?? liveTransport;
}

export const cloudinaryService = {
  isConfigured(): boolean {
    return activeTransport.getCredentials() !== null;
  },

  generateSignedUploadParams(options?: {
    subFolder?: string;
    publicId?: string;
  }): CloudinarySignedParams {
    const creds = activeTransport.getCredentials();
    if (!creds) {
      throw new AppError(
        503,
        "CLOUDINARY_NOT_CONFIGURED",
        "Cloudinary credentials are not configured yet. Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
      );
    }

    const baseFolder = env.CLOUDINARY_FOLDER.replace(/\/+$/, "");
    const folder = options?.subFolder
      ? `${baseFolder}/${options.subFolder.replace(/^\/+|\/+$/g, "")}`
      : baseFolder;

    const timestamp = Math.floor(Date.now() / 1000);
    const allowedFormats = ["jpg", "jpeg", "png", "webp"] as const;

    const signature = signCloudinaryParameters(
      {
        allowed_formats: allowedFormats.join(","),
        folder,
        public_id: options?.publicId,
        timestamp,
      },
      creds.apiSecret,
    );

    return {
      cloudName: creds.cloudName,
      apiKey: creds.apiKey,
      timestamp,
      folder,
      ...(options?.publicId ? { publicId: options.publicId } : {}),
      signature,
      uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/upload`,
      allowedFormats,
      maxBytes: env.UPLOAD_MAX_IMAGE_BYTES,
    };
  },

  async uploadImageBuffer(params: {
    buffer: Buffer;
    declaredMimeType?: string;
    subFolder: string;
    publicId?: string;
    filename?: string;
  }): Promise<CloudinaryUploadResult> {
    // Always validate MIME, size, and actual magic bytes BEFORE touching Cloudinary!
    const { mimeType } = validateUploadedImage({
      buffer: params.buffer,
      declaredMimeType: params.declaredMimeType,
    });

    if (!this.isConfigured()) {
      throw new AppError(
        503,
        "CLOUDINARY_NOT_CONFIGURED",
        "Cloudinary credentials are not configured yet. Set CLOUDINARY_* variables in backend/.env.",
      );
    }

    const baseFolder = env.CLOUDINARY_FOLDER.replace(/\/+$/, "");
    const folder = `${baseFolder}/${params.subFolder.replace(/^\/+|\/+$/g, "")}`;

    return activeTransport.uploadBuffer({
      buffer: params.buffer,
      mimeType,
      folder,
      publicId: params.publicId,
      filename: params.filename,
    });
  },

  async deleteImage(publicId: string | null | undefined): Promise<void> {
    if (!publicId || !this.isConfigured()) return;
    try {
      await activeTransport.destroy(publicId);
    } catch (err) {
      logger.warn({ err, publicId }, "cloudinary_destroy_failed");
    }
  },
};
