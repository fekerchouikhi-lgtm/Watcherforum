import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { apiOk } from "@/lib/http";
import { listAdminCompanies } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const url = request.nextUrl;
  const verifiedParam = url.searchParams.get("verified");
  const pendingParam = url.searchParams.get("pending");
  const limitParam = Number(url.searchParams.get("limit") ?? "");

  const companies = await listAdminCompanies({
    query: url.searchParams.get("q")?.trim() || undefined,
    verified: verifiedParam === null ? undefined : verifiedParam === "true",
    pending: pendingParam === "true",
    limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
  });

  return apiOk({ companies });
}
