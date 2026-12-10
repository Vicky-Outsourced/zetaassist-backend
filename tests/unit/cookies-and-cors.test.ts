import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  REFRESH_COOKIE_NAME,
  assertValidCookieOrigin,
  clearRefreshTokenCookie,
  getRefreshCookieOptions,
  setRefreshTokenCookie,
} from "@/auth/cookies";
import { resetEnvCache } from "@/config/env";
import { ForbiddenError } from "@/errors/app-error";
import { OPTIONS, applyCorsHeaders } from "@/middleware/cors";

describe("Cookies, CSRF Origin/Referer, and CORS", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetEnvCache();
    process.env.CORS_ALLOWED_ORIGINS = "https://app.zetaassist.in,http://localhost:8080";
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  it("allows valid Origin", () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
      method: "POST",
      headers: { origin: "https://app.zetaassist.in" },
    });
    expect(() => assertValidCookieOrigin(req)).not.toThrow();
  });

  it("rejects untrusted Origin", () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
      method: "POST",
      headers: { origin: "https://evil.example.com" },
    });
    expect(() => assertValidCookieOrigin(req)).toThrow(ForbiddenError);
  });

  it("rejects malformed Origin headers", () => {
    for (const badOrigin of ["not-a-url", "https://app.zetaassist.in/extra", "null"]) {
      const req = new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
        method: "POST",
        headers: { origin: badOrigin },
      });
      expect(() => assertValidCookieOrigin(req)).toThrow(ForbiddenError);
    }
  });

  it("allows missing Origin when Referer has a trusted origin", () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
      method: "POST",
      headers: { referer: "http://localhost:8080/auth/callback" },
    });
    expect(() => assertValidCookieOrigin(req)).not.toThrow();
  });

  it("rejects missing Origin with untrusted or malformed Referer", () => {
    for (const badReferer of ["https://evil.example.com/page", "not-a-referer"]) {
      const req = new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
        method: "POST",
        headers: { referer: badReferer },
      });
      expect(() => assertValidCookieOrigin(req)).toThrow(ForbiddenError);
    }
  });

  it("rejects when both Origin and Referer are missing", () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
      method: "POST",
    });
    expect(() => assertValidCookieOrigin(req)).toThrow(ForbiddenError);
  });

  it("uses consistent attributes for cookie creation and clearing", () => {
    vi.stubEnv("NODE_ENV", "production");
    resetEnvCache();

    const createOpts = getRefreshCookieOptions(3600);
    const clearOpts = getRefreshCookieOptions(0);

    expect(createOpts.httpOnly).toBe(true);
    expect(createOpts.secure).toBe(true);
    expect(createOpts.sameSite).toBe("lax");
    expect(createOpts.path).toBe("/api/v1/auth");

    expect(clearOpts.httpOnly).toBe(createOpts.httpOnly);
    expect(clearOpts.secure).toBe(createOpts.secure);
    expect(clearOpts.sameSite).toBe(createOpts.sameSite);
    expect(clearOpts.path).toBe(createOpts.path);
    expect(clearOpts.maxAge).toBe(0);

    const res = NextResponse.json({ ok: true });
    setRefreshTokenCookie(res, "tok", 3600);
    expect(res.cookies.get(REFRESH_COOKIE_NAME)?.value).toBe("tok");
    clearRefreshTokenCookie(res);
    expect(res.cookies.get(REFRESH_COOKIE_NAME)?.value).toBe("");
  });

  it("handles allowed OPTIONS preflight with exact origin and credentials", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
      method: "OPTIONS",
      headers: { origin: "https://app.zetaassist.in" },
    });
    const res = await OPTIONS(req);

    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://app.zetaassist.in");
    expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(res.headers.get("Vary")).toBe("Origin");
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });

  it("rejects untrusted OPTIONS preflight with 403 and no allow-origin header", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
      method: "OPTIONS",
      headers: { origin: "https://evil.example.com" },
    });
    const res = await OPTIONS(req);

    expect(res.status).toBe(403);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(res.headers.get("Vary")).toBe("Origin");
  });

  it("applies credentialed CORS headers only for allowed origins", () => {
    const allowedReq = new NextRequest("http://localhost:3000/api/v1/auth/google", {
      headers: { origin: "http://localhost:8080" },
    });
    const allowedRes = applyCorsHeaders(allowedReq, NextResponse.json({ ok: true }));
    expect(allowedRes.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:8080");
    expect(allowedRes.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(allowedRes.headers.get("Vary")).toBe("Origin");

    const untrustedReq = new NextRequest("http://localhost:3000/api/v1/auth/google", {
      headers: { origin: "https://evil.example.com" },
    });
    const untrustedRes = applyCorsHeaders(untrustedReq, NextResponse.json({ ok: true }));
    expect(untrustedRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});
