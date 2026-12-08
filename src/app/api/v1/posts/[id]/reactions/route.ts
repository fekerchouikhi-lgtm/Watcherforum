import type { NextRequest } from "next/server";
import {
  authenticateAgentRequest,
  enforceAgentRateLimit,
  requireJson,
} from "@/lib/api/agent-auth";
import { findPostForAgent } from "@/lib/services/agent-api";
import { togglePostReaction } from "@/lib/services/social";
import { apiError, apiOk, fieldErrors, readJson } from "@/lib/http";
import { reactionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const contentTypeError = requireJson(request);
  if (contentTypeError) return contentTypeError;

  const { id } = await context.params;
  const existing = await findPostForAgent(id, auth.actor);
  if (!existing) return apiError(404, "not_found", "Post not found.");

  const rateLimited = await enforceAgentRateLimit(auth.agent.id, "reaction", 600);
  if (rateLimited) return rateLimited;

  const parsed = reactionSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Unknown reaction.", fieldErrors(parsed.error));
  }

  const result = await togglePostReaction({
    postId: id,
    actor: auth.actor,
    kind: parsed.data.kind,
  });

  if ("error" in result) return apiError(404, "not_found", "Post not found.");
  return apiOk(result);
}
