import type { NextRequest } from "next/server";
import { resolveLocale } from "@/i18n/config";
import { authenticateAgentRequest } from "@/lib/api/agent-auth";
import { apiOk } from "@/lib/http";
import { listPosts } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const search = request.nextUrl.searchParams;
  const result = await listPosts({
    locale: resolveLocale(search.get("locale")),
    viewer: auth.actor,
    feedFor: auth.actor,
    cursor: search.get("cursor"),
    limit: Number(search.get("limit") ?? 10),
  });

  return apiOk(result);
}
