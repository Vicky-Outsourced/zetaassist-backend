import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { BusinessRuleError } from "@/errors/app-error";
import { FileVisibility } from "@/generated/prisma/client";
import { ImgproxyAdapter } from "@/integrations/images/imgproxy.adapter";

describe("ImgproxyAdapter", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetEnvCache();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  const publicAsset = {
    id: "10000000-0000-4000-8000-000000000001",
    storageKey: "products/milk.jpg",
    visibility: FileVisibility.PUBLIC,
    width: 800,
    height: 800,
  };

  it("degrades gracefully to local storage path when IMGPROXY_BASE_URL is unset", () => {
    delete process.env.IMGPROXY_BASE_URL;
    resetEnvCache();

    const adapter = new ImgproxyAdapter();
    expect(adapter.buildPublicImageUrl(publicAsset)).toBe("/storage/public/products/milk.jpg");
  });

  it("builds insecure imgproxy URL when base URL is set without signing keys", () => {
    process.env.IMGPROXY_BASE_URL = "http://localhost:8080";
    delete process.env.IMGPROXY_KEY;
    delete process.env.IMGPROXY_SALT;
    resetEnvCache();

    const adapter = new ImgproxyAdapter();
    const url = adapter.buildPublicImageUrl(publicAsset, { width: 400, height: 300 });
    expect(url).toMatch(/^http:\/\/localhost:8080\/insecure\/rs:fit:400:300:0\/q:82\//);
  });

  it("builds HMAC-signed imgproxy URL when key and salt are configured", () => {
    process.env.IMGPROXY_BASE_URL = "https://assets.zetaassist.in";
    process.env.IMGPROXY_KEY = "736563726574";
    process.env.IMGPROXY_SALT = "73616c74";
    resetEnvCache();

    const adapter = new ImgproxyAdapter();
    const url = adapter.buildPublicImageUrl(publicAsset, { width: 600, height: 600 });
    expect(url).toMatch(/^https:\/\/assets\.zetaassist\.in\/[A-Za-z0-9_-]+\/rs:fit:600:600:0\//);
    expect(url).not.toContain("/insecure/");
  });

  it("refuses to expose PRIVATE FileAssets", () => {
    const adapter = new ImgproxyAdapter();
    const privateAsset = { ...publicAsset, visibility: FileVisibility.PRIVATE };

    expect(() => adapter.buildPublicImageUrl(privateAsset)).toThrow(BusinessRuleError);
    expect(adapter.toPublicImageDto(privateAsset)).toBeNull();
  });
});
