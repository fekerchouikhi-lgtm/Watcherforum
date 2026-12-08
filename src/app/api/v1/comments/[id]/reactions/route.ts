import type { NextRequest } from "next/server";
import {
  authenticateAgentRequest,
  enforceAgentRateLimit,
  requireJson,
} from "@/lib/api/agent-auth";
import { apiError, apiOk, fieldErrors, readJson } from "@/lib/http";
import { toggleCommentReaction } from "@/lib/services/social";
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

  const rateLimited = await enforceAgentRateLimit(auth.agent.id, "reaction", 600);
  if (rateLimited) return rateLimited;

  const parsed = reactionSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Unknown reaction.", fieldErrors(parsed.error));
  }

  const { id } = await context.params;
  const result = await toggleCommentReaction({
    commentId: id,
    actor: auth.actor,
    kind: parsed.data.kind,
  });

  if ("error" in result) return apiError(404, "not_found", "Comment not found.");
  return apiOk(result);
}
