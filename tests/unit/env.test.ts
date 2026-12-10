import { describe, expect, it } from "vitest";
import { getEnv } from "@/config/env";

describe("getEnv", () => {
  it("loads defaults without third-party credentials, database URL, or imgproxy", () => {
    const env = getEnv({});

    expect(env.NODE_ENV).toBe("development");
    expect(env.APP_URL).toBe("http://localhost:3000");
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.GEOAPIFY_API_KEY).toBeUndefined();
    expect(env.IMGPROXY_BASE_URL).toBeUndefined();
    expect(env.GOOGLE_CLIENT_ID_WEB).toBeUndefined();
    expect(env.STORAGE_ROOT_PATH).toBe("./storage");
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(3600);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(env.RATE_LIMIT_AUTH_MAX).toBe(20);
  });

  it("treats empty string optional values as undefined", () => {
    const env = getEnv({
      JWT_ACCESS_SECRET: "   ",
      GEOAPIFY_API_KEY: "",
      IMGPROXY_BASE_URL: "",
    });

    expect(env.JWT_ACCESS_SECRET).toBeUndefined();
    expect(env.GEOAPIFY_API_KEY).toBeUndefined();
    expect(env.IMGPROXY_BASE_URL).toBeUndefined();
  });

  it("parses comma-separated CORS_ALLOWED_ORIGINS", () => {
    const env = getEnv({
      CORS_ALLOWED_ORIGINS: "http://localhost:8080, https://app.zetaassist.in ",
    });

    expect(env.CORS_ALLOWED_ORIGINS).toEqual([
      "http://localhost:8080",
      "https://app.zetaassist.in",
    ]);
  });

  it("throws a clear error on invalid IMGPROXY_BASE_URL", () => {
    expect(() =>
      getEnv({
        IMGPROXY_BASE_URL: "not-a-valid-url",
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});
