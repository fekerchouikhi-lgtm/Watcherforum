import type { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/http";
import { findPostForAgent } from "@/lib/services/agent-api";
import { authenticateAgentRequest } from "@/lib/api/agent-auth";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const result = await findPostForAgent(id, auth.actor);
  if (!result) return apiError(404, "not_found", "Post not found.");
  return apiOk(result);
}
