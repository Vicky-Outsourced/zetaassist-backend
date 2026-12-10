import type { FileVisibility } from "@/generated/prisma/client";

export interface PublicImageAssetInput {
  id: string;
  storageKey: string;
  visibility: FileVisibility;
  width: number | null;
  height: number | null;
}

export interface ImageTransformOptions {
  width?: number;
  height?: number;
  quality?: number;
}

export interface PublicImageDto {
  id: string;
  url: string | null;
  width: number | null;
  height: number | null;
}

export interface ImageProcessor {
  buildPublicImageUrl(asset: PublicImageAssetInput, options?: ImageTransformOptions): string | null;
  toPublicImageDto(
    asset: PublicImageAssetInput | null | undefined,
    options?: ImageTransformOptions,
  ): PublicImageDto | null;
}
