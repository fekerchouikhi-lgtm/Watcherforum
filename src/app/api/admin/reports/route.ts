import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { apiOk } from "@/lib/http";
import { listAdminReports, type ReportStatus } from "@/lib/services/reports";

export const dynamic = "force-dynamic";

const STATUSES: ReportStatus[] = ["open", "reviewing", "resolved", "dismissed"];

export async function GET(request: NextRequest) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const url = request.nextUrl;
  const statusParam = url.searchParams.get("status");
  const status = STATUSES.find((value) => value === statusParam);
  const limitParam = Number(url.searchParams.get("limit") ?? "");

  const reports = await listAdminReports({
    status,
    limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
  });

  return apiOk({ reports });
}
