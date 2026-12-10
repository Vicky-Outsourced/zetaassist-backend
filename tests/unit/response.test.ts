import { describe, expect, it } from "vitest";
import { created, noContent, ok, paginated } from "@/utils/response";

describe("response helpers", () => {
  it("formats ok response with standard envelope", async () => {
    const res = ok({ id: "123" }, "Fetched");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { id: "123" },
      message: "Fetched",
    });
  });

  it("formats created response with 201 status", async () => {
    const res = created({ id: "456" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      success: true,
      data: { id: "456" },
      message: "Resource created successfully",
    });
  });

  it("formats paginated response", async () => {
    const res = paginated([{ id: "1" }], {
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: [{ id: "1" }],
      pagination: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      },
    });
  });

  it("formats 204 noContent response", () => {
    const res = noContent();
    expect(res.status).toBe(204);
  });
});
