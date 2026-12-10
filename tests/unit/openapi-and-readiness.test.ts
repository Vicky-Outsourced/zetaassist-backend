import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertProductionEnv, resetEnvCache } from "@/config/env";
import { generateOpenApiDocument } from "@/openapi/spec";

vi.mock("@/repositories/prisma", () => ({
  prisma: {
    $queryRawUnsafe: vi.fn(),
  },
}));

import { prisma } from "@/repositories/prisma";
import { GET as docsGet } from "../../app/api/docs/route";
import { GET as openApiGet } from "../../app/api/openapi.json/route";
import { GET as readyGet } from "../../app/api/v1/health/ready/route";

function collectImplementedOperations(apiV1Dir: string): Set<string> {
  const operations = new Set<string>();

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name === "route.ts") {
        const rel = path.relative(apiV1Dir, dir).replace(/\\/g, "/");
        const openApiPath = `/api/v1${rel ? `/${rel}` : ""}`.replace(/\[([^\]]+)\]/g, "{$1}");
        const content = fs.readFileSync(fullPath, "utf8");
        const matches = content.matchAll(/export\s+const\s+(GET|POST|PATCH|PUT|DELETE)\s*=/g);
        for (const match of matches) {
          operations.add(`${match[1]!.toLowerCase()} ${openApiPath}`);
        }
      }
    }
  }

  walk(apiV1Dir);
  return operations;
}

describe("Phase 9 Unit Tests: OpenAPI 3.1, Swagger UI, Env & Readiness", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("generates a valid OpenAPI 3.1.0 specification matching 100% of implemented /api/v1 routes", () => {
    const spec = generateOpenApiDocument();

    expect(spec.openapi).toBe("3.1.0");
    expect(spec.info.title).toBe("ZetaAssist API");
    expect(spec.components?.securitySchemes).toHaveProperty("BearerAuth");
    expect(spec.components?.securitySchemes).toHaveProperty("RefreshCookieAuth");
    expect(spec.components?.schemas).toHaveProperty("PaginationMeta");
    expect(spec.components?.schemas).toHaveProperty("ApiErrorResponse");

    const documentedOps = new Set<string>();
    const paths = spec.paths ?? {};
    for (const [routePath, pathItem] of Object.entries(paths)) {
      if (!pathItem) continue;
      for (const method of ["get", "post", "patch", "put", "delete"] as const) {
        if (pathItem[method]) {
          documentedOps.add(`${method} ${routePath}`);
        }
      }
    }

    const apiV1Dir = path.resolve(process.cwd(), "app", "api", "v1");
    const implementedOps = collectImplementedOperations(apiV1Dir);

    // Every implemented operation must be documented
    for (const op of implementedOps) {
      expect(documentedOps.has(op), `Missing OpenAPI documentation for: ${op}`).toBe(true);
    }

    // No nonexistent operation may be documented
    for (const op of documentedOps) {
      expect(implementedOps.has(op), `Documented nonexistent operation: ${op}`).toBe(true);
    }

    expect(documentedOps.size).toBe(implementedOps.size);
  });

  it("serves OpenAPI JSON and Swagger UI in development/test and blocks them in production unless enabled", async () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.API_DOCS_ENABLED;
    resetEnvCache();

    const specRes = await openApiGet(new NextRequest("http://localhost:3000/api/openapi.json"));
    expect(specRes.status).toBe(200);
    const specBody = await specRes.json();
    expect(specBody.openapi).toBe("3.1.0");

    const docsRes = await docsGet(new NextRequest("http://localhost:3000/api/docs"));
    expect(docsRes.status).toBe(200);
    expect(docsRes.headers.get("content-type")).toContain("text/html");
    const html = await docsRes.text();
    expect(html).toContain("/api/openapi.json");
    expect(html).toContain("SwaggerUIBundle");

    // Production disables docs by default
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@localhost:5432/zetaassist");
    vi.stubEnv("JWT_ACCESS_SECRET", "prod-secret-minimum-32-characters-long");
    delete process.env.API_DOCS_ENABLED;
    resetEnvCache();

    const prodSpecRes = await openApiGet(new NextRequest("http://localhost:3000/api/openapi.json"));
    expect(prodSpecRes.status).toBe(404);

    const prodDocsRes = await docsGet(new NextRequest("http://localhost:3000/api/docs"));
    expect(prodDocsRes.status).toBe(404);
  });

  it("fails safely in production when mandatory DATABASE_URL or JWT_ACCESS_SECRET is missing", () => {
    expect(() =>
      assertProductionEnv({
        NODE_ENV: "production",
      }),
    ).toThrow(/Invalid production environment configuration/);

    expect(() =>
      assertProductionEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/zetaassist",
        JWT_ACCESS_SECRET: "too-short",
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it("reports 200 on /api/v1/health/ready when PostgreSQL responds and 503 when unreachable", async () => {
    vi.spyOn(prisma, "$queryRawUnsafe").mockResolvedValueOnce([{ "?column?": 1 }]);
    const okRes = await readyGet(new NextRequest("http://localhost:3000/api/v1/health/ready"));
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.data.database).toBe("connected");

    vi.spyOn(prisma, "$queryRawUnsafe").mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const failRes = await readyGet(new NextRequest("http://localhost:3000/api/v1/health/ready"));
    expect(failRes.status).toBe(503);
    const failBody = await failRes.json();
    expect(failBody.success).toBe(false);
    expect(failBody.error.code).toBe("SERVICE_UNAVAILABLE");
  });
});
