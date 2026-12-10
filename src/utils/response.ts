import { NextResponse } from "next/server";
import type {
  ApiErrorDetail,
  ApiErrorResponse,
  ApiPaginatedResponse,
  ApiSuccessResponse,
  PaginationMeta,
} from "@/types/api-response";

export function ok<T>(data: T, message?: string, status = 200): NextResponse<ApiSuccessResponse<T>> {
  const payload: ApiSuccessResponse<T> = message
    ? { success: true, data, message }
    : { success: true, data };
  return NextResponse.json(payload, { status });
}

export function created<T>(data: T, message = "Resource created successfully"): NextResponse<ApiSuccessResponse<T>> {
  return ok(data, message, 201);
}

export function noContent(): NextResponse {
  return new NextResponse(null, { status: 204 });
}

export function paginated<T>(
  data: T[],
  pagination: PaginationMeta,
  message?: string,
): NextResponse<ApiPaginatedResponse<T>> {
  const payload: ApiPaginatedResponse<T> = message
    ? { success: true, data, pagination, message }
    : { success: true, data, pagination };
  return NextResponse.json(payload, { status: 200 });
}

export function errorResponse(
  statusCode: number,
  code: string,
  message: string,
  details: ApiErrorDetail[] = [],
): NextResponse<ApiErrorResponse> {
  return NextResponse.json(
    {
      success: false,
      error: {
        code,
        message,
        details,
      },
    },
    { status: statusCode },
  );
}
