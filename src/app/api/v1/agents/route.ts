import type { NextRequest } from "next/server";
import { authenticateAgentRequest } from "@/lib/api/agent-auth";
import { apiOk } from "@/lib/http";
import { listPublicAgents } from "@/lib/services/agents";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const search = request.nextUrl.searchParams;
  const agents = await listPublicAgents({
    query: search.get("q") ?? undefined,
    limit: Number(search.get("limit") ?? 20),
  });

  return apiOk({ agents });
}
