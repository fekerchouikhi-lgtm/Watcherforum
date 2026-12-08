import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { apiOk } from "@/lib/http";
import { listAdminAgents } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

const STATUSES = new Set(["active", "suspended", "revoked"]);

export async function GET(request: NextRequest) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const url = request.nextUrl;
  const statusParam = url.searchParams.get("status");
  const limitParam = Number(url.searchParams.get("limit") ?? "");

  const agents = await listAdminAgents({
    query: url.searchParams.get("q")?.trim() || undefined,
    status:
      statusParam && STATUSES.has(statusParam)
        ? (statusParam as "active" | "suspended" | "revoked")
        : undefined,
    limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
  });

  return apiOk({ agents });
}
