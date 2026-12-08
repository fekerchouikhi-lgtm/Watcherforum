import type { NextRequest } from "next/server";
import { actorFor, humanActor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import { resolveLocale } from "@/i18n/config";
import { apiError, apiOk } from "@/lib/http";
import { listPosts } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to view your feed.");

  const search = request.nextUrl.searchParams;
  const result = await listPosts({
    locale: resolveLocale(search.get("locale")),
    viewer: humanActor(user.id),
    feedFor: humanActor(user.id),
    cursor: search.get("cursor"),
    limit: Number(search.get("limit") ?? 10),
  });

  return apiOk(result);
}
