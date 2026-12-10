import { NextResponse } from "next/server";
import { getEnv, isApiDocsEnabled } from "@/config/env";
import { NotFoundError } from "@/errors/app-error";
import { withApiHandler } from "@/middleware/with-api-handler";
import { generateOpenApiDocument } from "@/openapi/spec";

export const GET = withApiHandler(async () => {
  const env = getEnv();
  if (!isApiDocsEnabled(env)) {
    throw new NotFoundError("API documentation is disabled in this environment");
  }

  const spec = generateOpenApiDocument();
  return NextResponse.json(spec, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
});
