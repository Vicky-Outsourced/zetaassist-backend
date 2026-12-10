import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { BadRequestError } from "@/errors/app-error";
import { withApiHandler } from "@/middleware/with-api-handler";
import { ok } from "@/utils/response";

describe("withApiHandler", () => {
  it("attaches security headers and X-Request-Id on success", async () => {
    const handler = withApiHandler(async (_req, ctx) => {
      return ok({ requestId: ctx.requestId });
    });

    const request = new NextRequest("http://localhost:3000/api/v1/test", {
      headers: { "x-request-id": "req-123" },
    });
    const response = await handler(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Request-Id")).toBe("req-123");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
  });

  it("catches thrown AppError and returns normalized error response", async () => {
    const handler = withApiHandler(async () => {
      throw new BadRequestError("Invalid query parameter");
    });

    const request = new NextRequest("http://localhost:3000/api/v1/test");
    const response = await handler(request);

    expect(response.status).toBe(400);
    expect(response.headers.get("X-Request-Id")).toBeTruthy();
    expect(await response.json()).toEqual({
      success: false,
      error: {
        code: "BAD_REQUEST",
        message: "Invalid query parameter",
        details: [],
      },
    });
  });
});
