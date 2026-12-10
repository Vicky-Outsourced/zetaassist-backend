import pino from "pino";
import { APP_CONSTANTS } from "@/config/constants";
import { getEnv } from "@/config/env";

const REDACTED_FIELDS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "headers.authorization",
  "headers.cookie",
  "authorization",
  "idToken",
  "accessToken",
  "refreshToken",
  "password",
  "secret",
  "jwtAccessSecret",
  "geoapifyApiKey",
  "imgproxyKey",
  "imgproxySalt",
  "email",
  "mobile",
  "fullAddress",
  "*.authorization",
  "*.idToken",
  "*.accessToken",
  "*.refreshToken",
  "*.password",
  "*.secret",
  "*.email",
  "*.mobile",
  "*.fullAddress",
];

function createLogger(): pino.Logger {
  const env = getEnv();

  return pino({
    name: APP_CONSTANTS.SERVICE_NAME,
    level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
    redact: {
      paths: REDACTED_FIELDS,
      censor: "[REDACTED]",
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

export const logger = createLogger();
