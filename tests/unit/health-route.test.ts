import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "../../app/api/v1/health/route";

describe("GET /api/v1/health", () => {
  it("returns healthy status in standard API envelope", async () => {
    const request = new NextRequest("http://localhost:3000/api/v1/health");
    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toBe("Service is healthy");
    expect(body.data.status).toBe("ok");
    expect(body.data.service).toBe("zetaassist-backend");
    expect(body.data.apiVersion).toBe("v1");
    expect(body.data.timezone).toBe("Asia/Kolkata");
    expect(typeof body.data.timestamp).toBe("string");
  });
});
