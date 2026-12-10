import type { NextRequest } from "next/server";
import { BadRequestError } from "@/errors/app-error";

export async function parseJsonBody(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }
}

export async function parseOptionalJsonBody(request: NextRequest): Promise<unknown | undefined> {
  const text = await request.text();
  if (text.trim() === "") {
    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }
}
