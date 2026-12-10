import type { NextRequest } from "next/server";
import { getEnv } from "@/config/env";
import { RateLimitError } from "@/errors/app-error";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

function getClientKey(request: NextRequest, scope: string): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  return `${scope}:${ip}`;
}

export function enforceAuthRateLimit(request: NextRequest, scope: string): void {
  const env = getEnv();
  if (env.NODE_ENV === "test") {
    return;
  }

  const maxRequests = env.RATE_LIMIT_AUTH_MAX;
  const windowMs = 60_000;
  const now = Date.now();
  const key = getClientKey(request, scope);

  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  if (current.count >= maxRequests) {
    throw new RateLimitError("Too many authentication requests. Please try again shortly.");
  }

  current.count += 1;
}

export function resetRateLimitBuckets(): void {
  buckets.clear();
}
