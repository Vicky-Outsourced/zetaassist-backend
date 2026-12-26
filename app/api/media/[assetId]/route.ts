import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPgPool } from "@/repositories/pg-pool";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function publicMediaCorsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin");
  return {
    // Public catalogue images must load cross-origin in Flutter Web CanvasKit (fetch/XHR)
    // as well as mobile clients and browsers.
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
    "Cross-Origin-Resource-Policy": "cross-origin",
    Vary: "Origin",
  };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...publicMediaCorsHeaders(req),
      "Access-Control-Max-Age": "86400",
    },
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ assetId: string }> },
) {
  const corsHeaders = publicMediaCorsHeaders(req);
  const { assetId } = await context.params;
  if (!UUID_REGEX.test(assetId)) {
    return NextResponse.json(
      { error: "Invalid media asset identifier." },
      { status: 400, headers: corsHeaders },
    );
  }

  try {
    const pool = getPgPool();
    const result = await pool.query(
      `
      SELECT id, mime_type, size_bytes, checksum_sha256, visibility, data
      FROM file_assets
      WHERE id = $1::uuid
      LIMIT 1
      `,
      [assetId],
    );

    if (result.rows.length === 0) {
      return NextResponse.json(
        { error: "Media asset not found." },
        { status: 404, headers: corsHeaders },
      );
    }

    const row = result.rows[0];
    // Public catalogue endpoint never serves PRIVATE assets.
    if (row.visibility !== "PUBLIC") {
      return NextResponse.json(
        { error: "Media asset not found." },
        { status: 404, headers: corsHeaders },
      );
    }

    if (!row.data || !Buffer.isBuffer(row.data) || row.data.length === 0) {
      return NextResponse.json(
        { error: "Media asset not found." },
        { status: 404, headers: corsHeaders },
      );
    }

    const buffer: Buffer = row.data;
    const checksum =
      typeof row.checksum_sha256 === "string" && row.checksum_sha256.length > 0
        ? row.checksum_sha256
        : crypto.createHash("sha256").update(buffer).digest("hex");
    const etag = `"${checksum}"`;

    const ifNoneMatch = req.headers.get("if-none-match");
    if (ifNoneMatch && ifNoneMatch === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ...corsHeaders,
          ETag: etag,
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": row.mime_type || "application/octet-stream",
        "Content-Length": String(buffer.length),
        ETag: etag,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve media asset." },
      { status: 500, headers: corsHeaders },
    );
  }
}
