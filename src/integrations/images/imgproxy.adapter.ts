import { DatabaseMediaAdapter } from "@/integrations/images/database-media.adapter";

/**
 * Compatibility re-export: all image delivery now uses PostgreSQL BYTEA
 * served via `GET /api/media/{assetId}`. imgproxy is no longer used.
 */
export {
  DatabaseMediaAdapter as ImgproxyAdapter,
  getImageProcessor,
  setImageProcessorForTests,
} from "@/integrations/images/database-media.adapter";

export { DatabaseMediaAdapter };
