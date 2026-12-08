import { NextResponse } from "next/server";

export type FieldErrors = Record<string, string[]>;

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...(details === undefined ? {} : { details }) } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export function apiOk(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

/**
 * Guards every mutating request: JSON content type (which browsers cannot
 * send cross-origin without a CORS preflight) plus an Origin/Host match.
 */
export function guardMutation(request: Request): NextResponse | null {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return apiError(
      415,
      "unsupported_media_type",
      "Requests must use Content-Type: application/json.",
    );
  }

  const origin = request.headers.get("origin");
  if (origin) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      return apiError(403, "forbidden_origin", "Origin header is not a valid URL.");
    }
    if (parsed.host !== request.headers.get("host")) {
      return apiError(403, "forbidden_origin", "Cross-origin requests are not allowed.");
    }
  }

  return null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("cf-connecting-ip") ?? "127.0.0.1";
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function fieldErrors(error: {
  flatten: () => { fieldErrors: Record<string, string[] | undefined> };
}): FieldErrors {
  const flattened = error.flatten().fieldErrors;
  const entries = Object.entries(flattened).filter(
    (entry): entry is [string, string[]] => Array.isArray(entry[1]),
  );
  return Object.fromEntries(entries);
}
