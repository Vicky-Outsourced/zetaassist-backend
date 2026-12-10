import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from "@/errors/app-error";
import { normalizeError } from "@/errors/error-handler";

describe("normalizeError", () => {
  it("maps AppError subclasses to standard PRD error envelopes", () => {
    const result = normalizeError(new NotFoundError("Booking not found"));
    expect(result.statusCode).toBe(404);
    expect(result.body).toEqual({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "Booking not found",
        details: [],
      },
    });

    const conflict = normalizeError(new ConflictError("Duplicate request"));
    expect(conflict.statusCode).toBe(409);
    expect(conflict.body.error.code).toBe("CONFLICT");

    const business = normalizeError(new BusinessRuleError("Mobile number is required"));
    expect(business.statusCode).toBe(422);
    expect(business.body.error.code).toBe("BUSINESS_RULE_VIOLATION");

    const auth = normalizeError(new UnauthorizedError());
    expect(auth.statusCode).toBe(401);
    expect(auth.body.error.code).toBe("UNAUTHORIZED");
  });

  it("maps ZodError to 400 VALIDATION_ERROR with field details", () => {
    const schema = z.object({ name: z.string().min(2) });
    const parsed = schema.safeParse({ name: "" });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    const result = normalizeError(parsed.error);
    expect(result.statusCode).toBe(400);
    expect(result.body.success).toBe(false);
    expect(result.body.error.code).toBe("VALIDATION_ERROR");
    expect(result.body.error.details[0]?.field).toBe("name");
  });

  it("hides internal error messages and stack traces for unexpected errors", () => {
    const result = normalizeError(new Error("ECONNREFUSED postgres://secret:pass@db:5432"));
    expect(result.statusCode).toBe(500);
    expect(result.body).toEqual({
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred",
        details: [],
      },
    });
  });
});
