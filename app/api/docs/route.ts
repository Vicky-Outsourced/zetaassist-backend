import { NextResponse } from "next/server";
import { getEnv, isApiDocsEnabled } from "@/config/env";
import { NotFoundError } from "@/errors/app-error";
import { withApiHandler } from "@/middleware/with-api-handler";

const SWAGGER_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ZetaAssist API — Swagger UI</title>
    <link
      rel="stylesheet"
      href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"
    />
    <style>
      body { margin: 0; background: #fafafa; font-family: system-ui, -apple-system, sans-serif; }
      .za-banner {
        background: #0f172a;
        color: #f8fafc;
        padding: 10px 24px;
        font-size: 13px;
        line-height: 1.5;
      }
      .za-banner code {
        background: rgba(255,255,255,0.12);
        padding: 2px 5px;
        border-radius: 4px;
      }
    </style>
  </head>
  <body>
    <div class="za-banner">
      <strong>ZetaAssist API (/api/v1)</strong> — Use <strong>Authorize &rarr; BearerAuth</strong> with your ZetaAssist JWT access token from <code>POST /api/v1/auth/google</code>.
      Note: Web <code>HttpOnly</code> refresh cookies on <code>/api/v1/auth/refresh</code> and <code>/api/v1/auth/logout</code> are managed automatically by browsers on same-origin / CORS-allowlisted requests; Swagger UI cannot inspect or manually inject <code>HttpOnly</code> cookies.
    </div>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = function () {
        window.ui = SwaggerUIBundle({
          url: "/api/openapi.json",
          dom_id: "#swagger-ui",
          deepLinking: true,
          persistAuthorization: true,
          presets: [SwaggerUIBundle.presets.apis],
        });
      };
    </script>
  </body>
</html>`;

export const GET = withApiHandler(async () => {
  const env = getEnv();
  if (!isApiDocsEnabled(env)) {
    throw new NotFoundError("API documentation is disabled in this environment");
  }

  return new NextResponse(SWAGGER_HTML, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
});
