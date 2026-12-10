import { ZodError } from "zod";
import { AppError } from "@/errors/app-error";
import { logger } from "@/logging/logger";
import type { ApiErrorDetail, ApiErrorResponse } from "@/types/api-response";

export interface NormalizedErrorResult {
  statusCode: number;
  body: ApiErrorResponse;
}

/**
 * Converts known and unknown errors into the standard PRD error envelope.
 * Never exposes stack traces or internal database details in responses.
 */
export function normalizeError(error: unknown, requestId?: string): NormalizedErrorResult {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      body: {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      },
    };
  }

  if (error instanceof ZodError) {
    const details: ApiErrorDetail[] = error.issues.map((issue) => ({
      field: issue.path.join(".") || undefined,
      message: issue.message,
      code: issue.code,
    }));

    return {
      statusCode: 400,
      body: {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "The submitted information is invalid",
          details,
        },
      },
    };
  }

  logger.error(
    {
      requestId,
      err: error instanceof Error ? { name: error.name, message: error.message } : error,
    },
    "Unhandled internal server error",
  );

  return {
    statusCode: 500,
    body: {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred",
        details: [],
      },
    },
  };
}
