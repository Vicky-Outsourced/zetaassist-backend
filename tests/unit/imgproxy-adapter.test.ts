import { describe, expect, it } from "vitest";
import { FileVisibility } from "@/generated/prisma/client";
import { DatabaseMediaAdapter } from "@/integrations/images/database-media.adapter";

describe("DatabaseMediaAdapter", () => {
  const adapter = new DatabaseMediaAdapter();

  it("builds immutable /api/media/{assetId} URL for PUBLIC assets without imgproxy", () => {
    const url = adapter.buildPublicImageUrl({
      id: "08dd6d72-ee31-46c5-8d60-8cc8aab26e8e",
      storageKey: "db/products/08dd6d72-ee31-46c5-8d60-8cc8aab26e8e/chicken.png",
      visibility: FileVisibility.PUBLIC,
      width: 1200,
      height: 1200,
    });

    expect(url).toMatch(/\/api\/media\/08dd6d72-ee31-46c5-8d60-8cc8aab26e8e$/);
    expect(url).not.toContain("insecure");
    expect(url).not.toContain("local:///");
  });

  it("rejects PRIVATE assets when building public image URLs", () => {
    expect(() =>
      adapter.buildPublicImageUrl({
        id: "11111111-1111-4111-8111-111111111111",
        storageKey: "private/secret.png",
        visibility: FileVisibility.PRIVATE,
        width: 100,
        height: 100,
      }),
    ).toThrow(/Private file assets/i);
  });

  it("returns null DTO for missing or PRIVATE assets", () => {
    expect(adapter.toPublicImageDto(null)).toBeNull();
    expect(
      adapter.toPublicImageDto({
        id: "11111111-1111-4111-8111-111111111111",
        storageKey: "private/secret.png",
        visibility: FileVisibility.PRIVATE,
        width: 100,
        height: 100,
      }),
    ).toBeNull();
  });

  it("returns full PublicImageDto for PUBLIC assets", () => {
    const dto = adapter.toPublicImageDto({
      id: "08dd6d72-ee31-46c5-8d60-8cc8aab26e8e",
      storageKey: "db/products/08dd6d72-ee31-46c5-8d60-8cc8aab26e8e/chicken.png",
      visibility: FileVisibility.PUBLIC,
      width: 1200,
      height: 1200,
    });

    expect(dto).toEqual({
      id: "08dd6d72-ee31-46c5-8d60-8cc8aab26e8e",
      url: expect.stringMatching(/\/api\/media\/08dd6d72-ee31-46c5-8d60-8cc8aab26e8e$/),
      width: 1200,
      height: 1200,
    });
  });
});
