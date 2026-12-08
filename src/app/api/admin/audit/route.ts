import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { apiOk } from "@/lib/http";
import { listAuditLogs } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const url = request.nextUrl;
  const limitParam = Number(url.searchParams.get("limit") ?? "");

  const entries = await listAuditLogs({
    action: url.searchParams.get("action")?.trim() || undefined,
    entityType: url.searchParams.get("entityType")?.trim() || undefined,
    entityId: url.searchParams.get("entityId")?.trim() || undefined,
    limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
  });

  return apiOk({ entries });
}
