import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { apiOk } from "@/lib/http";
import { adminOverview } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  return apiOk({ overview: await adminOverview() });
}
