import type { NextRequest } from "next/server";
import { SESSION_COOKIE, revokeSession } from "@/lib/auth/session";
import { apiOk, guardMutation } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    await revokeSession(token);
  }

  const response = apiOk({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}
