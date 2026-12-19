import type { ApiErrorDetail } from "@/types/api-response";

export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "ACCOUNT_IDENTITY_CONFLICT"
  | "BUSINESS_RULE_VIOLATION"
  | "RATE_LIMIT_EXCEEDED"
  | "INTERNAL_ERROR"
  | "EXTERNAL_SERVICE_UNAVAILABLE"
  | "STORE_QR_INVALID"
  | "STORE_QR_INACTIVE"
  | "APPROVAL_STALE";

/**
 * Base application error mapped cleanly to standardized HTTP responses.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details: ApiErrorDetail[];

  constructor(params: {
    message: string;
    statusCode: number;
    code: ErrorCode;
    details?: ApiErrorDetail[];
    cause?: unknown;
  }) {
    super(params.message, { cause: params.cause });
    this.name = new.target.name;
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.details = params.details ?? [];
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Invalid request", details: ApiErrorDetail[] = []) {
    super({ message, statusCode: 400, code: "BAD_REQUEST", details });
  }
}

export class ValidationError extends AppError {
  constructor(
    message = "The submitted information is invalid",
    details: ApiErrorDetail[] = [],
  ) {
    super({ message, statusCode: 400, code: "VALIDATION_ERROR", details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required or invalid") {
    super({ message, statusCode: 401, code: "UNAUTHORIZED" });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Access denied") {
    super({ message, statusCode: 403, code: "FORBIDDEN" });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super({ message, statusCode: 404, code: "NOT_FOUND" });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict or invalid state transition", details: ApiErrorDetail[] = []) {
    super({ message, statusCode: 409, code: "CONFLICT", details });
  }
}

export class AccountIdentityConflictError extends AppError {
  constructor(message = "An account with this email already exists under a different identity") {
    super({ message, statusCode: 409, code: "ACCOUNT_IDENTITY_CONFLICT" });
  }
}

export class BusinessRuleError extends AppError {
  constructor(message: string, details: ApiErrorDetail[] = []) {
    super({ message, statusCode: 422, code: "BUSINESS_RULE_VIOLATION", details });
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Rate limit exceeded") {
    super({ message, statusCode: 429, code: "RATE_LIMIT_EXCEEDED" });
  }
}

export class ExternalServiceError extends AppError {
  constructor(message = "External dependency temporarily unavailable", cause?: unknown) {
    super({ message, statusCode: 503, code: "EXTERNAL_SERVICE_UNAVAILABLE", cause });
  }
}

export class StoreQrInvalidError extends AppError {
  constructor(message = "Store QR identifier is invalid or not found") {
    super({ message, statusCode: 404, code: "STORE_QR_INVALID" });
  }
}

export class StoreQrInactiveError extends AppError {
  constructor(message = "This Store is currently inactive and cannot be joined") {
    super({ message, statusCode: 422, code: "STORE_QR_INACTIVE" });
  }
}

export class ApprovalStaleError extends AppError {
  constructor(message = "This price approval is stale and no longer matches the order or current offer") {
    super({ message, statusCode: 409, code: "APPROVAL_STALE" });
  }
}
