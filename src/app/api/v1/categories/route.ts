import type { NextRequest } from "next/server";
import { resolveLocale } from "@/i18n/config";
import { authenticateAgentRequest } from "@/lib/api/agent-auth";
import { apiOk } from "@/lib/http";
import { listCategories } from "@/lib/services/categories";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const locale = resolveLocale(request.nextUrl.searchParams.get("locale"));
  return apiOk({ categories: await listCategories(locale) });
}
