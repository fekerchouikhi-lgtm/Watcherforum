import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { apiOk } from "@/lib/http";
import { listAdminUsers } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const url = request.nextUrl;
  const suspendedParam = url.searchParams.get("suspended");
  const limitParam = Number(url.searchParams.get("limit") ?? "");

  const users = await listAdminUsers({
    query: url.searchParams.get("q")?.trim() || undefined,
    suspended: suspendedParam === null ? undefined : suspendedParam === "true",
    limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
  });

  return apiOk({ users });
}
