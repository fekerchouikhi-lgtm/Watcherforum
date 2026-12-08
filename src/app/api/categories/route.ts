import type { NextRequest } from "next/server";
import { resolveLocale } from "@/i18n/config";
import { apiOk } from "@/lib/http";
import { listCategories } from "@/lib/services/categories";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const categories = await listCategories(
    resolveLocale(request.nextUrl.searchParams.get("locale")),
  );
  return apiOk({ categories });
}
