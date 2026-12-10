import crypto from "node:crypto";
import { getEnv } from "@/config/env";
import { BusinessRuleError } from "@/errors/app-error";
import { FileVisibility } from "@/generated/prisma/client";
import type {
  ImageProcessor,
  ImageTransformOptions,
  PublicImageAssetInput,
  PublicImageDto,
} from "@/integrations/images/image-processor.interface";

const MAX_DIMENSION = 2400;
const DEFAULT_QUALITY = 82;

function clampDimension(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(Math.floor(value), MAX_DIMENSION);
}

function encodeBase64Url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function signImgproxyPath(path: string, keyHex: string, saltHex: string): string {
  const key = Buffer.from(keyHex, "hex");
  const salt = Buffer.from(saltHex, "hex");
  const hmac = crypto.createHmac("sha256", key);
  hmac.update(salt);
  hmac.update(path);
  return encodeBase64Url(hmac.digest());
}

/**
 * Generates signed (or dev-insecure) URLs for local imgproxy.
 * Refuses to expose PRIVATE FileAssets and degrades gracefully if IMGPROXY_BASE_URL is unset.
 */
export class ImgproxyAdapter implements ImageProcessor {
  buildPublicImageUrl(
    asset: PublicImageAssetInput,
    options: ImageTransformOptions = {},
  ): string | null {
    if (asset.visibility !== FileVisibility.PUBLIC) {
      throw new BusinessRuleError("Private file assets cannot be exposed through public image URLs");
    }

    const env = getEnv();
    const baseUrl = env.IMGPROXY_BASE_URL?.replace(/\/+$/, "");
    if (!baseUrl) {
      // Graceful fallback when imgproxy is unconfigured or unavailable
      const cleanKey = asset.storageKey.replace(/^\/+/, "");
      return `/storage/public/${cleanKey}`;
    }

    const width = clampDimension(options.width);
    const height = clampDimension(options.height);
    const quality = Math.min(Math.max(Math.floor(options.quality ?? DEFAULT_QUALITY), 1), 100);

    const cleanKey = asset.storageKey.replace(/^\/+/, "");
    const sourceUrl = `local:///${cleanKey}`;
    const encodedSource = encodeBase64Url(sourceUrl);
    const processingPath = `/rs:fit:${width}:${height}:0/q:${quality}/${encodedSource}`;

    if (env.IMGPROXY_KEY && env.IMGPROXY_SALT) {
      const signature = signImgproxyPath(processingPath, env.IMGPROXY_KEY, env.IMGPROXY_SALT);
      return `${baseUrl}/${signature}${processingPath}`;
    }

    return `${baseUrl}/insecure${processingPath}`;
  }

  toPublicImageDto(
    asset: PublicImageAssetInput | null | undefined,
    options?: ImageTransformOptions,
  ): PublicImageDto | null {
    if (!asset) {
      return null;
    }

    if (asset.visibility !== FileVisibility.PUBLIC) {
      return null;
    }

    return {
      id: asset.id,
      url: this.buildPublicImageUrl(asset, options),
      width: asset.width,
      height: asset.height,
    };
  }
}

let defaultImageProcessor: ImageProcessor | null = null;

export function getImageProcessor(): ImageProcessor {
  if (!defaultImageProcessor) {
    defaultImageProcessor = new ImgproxyAdapter();
  }
  return defaultImageProcessor;
}

export function setImageProcessorForTests(processor: ImageProcessor | null): void {
  defaultImageProcessor = processor;
}
