import { z } from "zod";

const emptyStringToUndefined = (val: unknown): unknown => {
  if (typeof val === "string" && val.trim() === "") {
    return undefined;
  }
  return val;
};

const optionalString = z.preprocess(emptyStringToUndefined, z.string().min(1).optional());
const optionalUrl = z.preprocess(emptyStringToUndefined, z.string().url().optional());

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "staging", "production", "test"]).default("development"),
  APP_URL: z.preprocess(emptyStringToUndefined, z.string().url().default("http://localhost:3000")),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:8080")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),

  // Database (required from Phase 1+)
  DATABASE_URL: optionalString,

  // Auth & Session (required from Phase 2+)
  JWT_ACCESS_SECRET: optionalString,
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

  // Google SSO (required only for live Google token verification)
  GOOGLE_CLIENT_ID_WEB: optionalString,
  GOOGLE_CLIENT_ID_ANDROID: optionalString,
  GOOGLE_CLIENT_ID_IOS: optionalString,

  // Geoapify (optional — manual address entry works without it)
  GEOAPIFY_API_KEY: optionalString,

  // imgproxy (optional — API must start even when imgproxy is unavailable)
  IMGPROXY_BASE_URL: optionalUrl,
  IMGPROXY_KEY: optionalString,
  IMGPROXY_SALT: optionalString,

  // Local storage
  STORAGE_ROOT_PATH: z.string().min(1).default("./storage"),

  // Rate limiting
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(20),

  // API Documentation (defaults to enabled in development/test, disabled in production/staging)
  API_DOCS_ENABLED: z
    .preprocess(emptyStringToUndefined, z.enum(["true", "false"]).optional())
    .transform((value) => (value === undefined ? undefined : value === "true")),

  // Internal server-to-server operational API key (never exposed to clients)
  INTERNAL_ADMIN_API_KEY: optionalString,
});

export type EnvConfig = z.infer<typeof envSchema>;

export const validatedEnvSchema = envSchema.superRefine((data, ctx) => {
  if (data.NODE_ENV === "production") {
    if (!data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in production",
      });
    }
    if (!data.JWT_ACCESS_SECRET || data.JWT_ACCESS_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_ACCESS_SECRET"],
        message: "JWT_ACCESS_SECRET (minimum 32 characters) is required in production",
      });
    }
  }
});

export function assertProductionEnv(
  source: Record<string, string | undefined> = process.env,
): EnvConfig {
  const parsed = validatedEnvSchema.safeParse(source);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid production environment configuration: ${formatted}`);
  }
  return parsed.data;
}

export function isApiDocsEnabled(env: EnvConfig = getEnv()): boolean {
  if (env.API_DOCS_ENABLED !== undefined) {
    return env.API_DOCS_ENABLED;
  }
  return env.NODE_ENV === "development" || env.NODE_ENV === "test";
}

export type EnvConfigType = EnvConfig;

let cachedEnv: EnvConfig | null = null;

/**
 * Parses and caches validated environment configuration.
 * Safe to call at startup without third-party credentials or imgproxy.
 */
export function getEnv(source: Record<string, string | undefined> = process.env): EnvConfig {
  if (source === process.env && cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  if (source === process.env) {
    cachedEnv = parsed.data;
  }
  return parsed.data;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
