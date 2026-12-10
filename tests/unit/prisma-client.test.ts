import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/config/env";

describe("prisma repository client", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    vi.resetModules();
    resetEnvCache();
    (globalThis as { prisma?: unknown }).prisma = undefined;
  });

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    resetEnvCache();
    (globalThis as { prisma?: unknown }).prisma = undefined;
  });

  it("throws a clear error when DATABASE_URL is missing", async () => {
    delete process.env.DATABASE_URL;
    await expect(import("@/repositories/prisma")).rejects.toThrow(
      "DATABASE_URL is required to initialize PrismaClient",
    );
  });

  it("initializes PrismaClient with PrismaPg adapter when DATABASE_URL is set", async () => {
    process.env.DATABASE_URL =
      "postgresql://zetaassist:zetaassist_dev_password@localhost:5432/zetaassist?schema=public";
    const mod = await import("@/repositories/prisma");
    expect(mod.prisma).toBeDefined();
    await mod.prisma.$disconnect();
  });
});
