import { getEnv } from "@/config/env";
import { BusinessRuleError } from "@/errors/app-error";
import { FileVisibility } from "@/generated/prisma/client";
import type {
  ImageProcessor,
  ImageTransformOptions,
  PublicImageAssetInput,
  PublicImageDto,
} from "@/integrations/images/image-processor.interface";

/**
 * Generates canonical, immutable database-backed image delivery URLs pointing at
 * `GET /api/media/{assetId}`. Zero dependency on imgproxy or local filesystem storage.
 */
export class DatabaseMediaAdapter implements ImageProcessor {
  buildPublicImageUrl(
    asset: PublicImageAssetInput,
    _options: ImageTransformOptions = {},
  ): string | null {
    void _options;
    if (asset.visibility !== FileVisibility.PUBLIC) {
      throw new BusinessRuleError("Private file assets cannot be exposed through public image URLs");
    }

    const baseUrl = getEnv().APP_URL.replace(/\/+$/, "");
    return `${baseUrl}/api/media/${encodeURIComponent(asset.id)}`;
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
    defaultImageProcessor = new DatabaseMediaAdapter();
  }
  return defaultImageProcessor;
}

export function setImageProcessorForTests(processor: ImageProcessor | null): void {
  defaultImageProcessor = processor;
}
