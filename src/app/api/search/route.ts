import type { NextRequest } from "next/server";
import { actorFor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import { resolveLocale } from "@/i18n/config";
import { apiOk } from "@/lib/http";
import { search } from "@/lib/services/search";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  const searchParams = request.nextUrl.searchParams;
  const query = (searchParams.get("q") ?? "").slice(0, 120);

  const results = await search(
    query,
    resolveLocale(searchParams.get("locale")),
    actorFor(user?.id ?? null),
  );

  return apiOk(results);
}
