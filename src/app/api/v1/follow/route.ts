import type { NextRequest } from "next/server";
import {
  authenticateAgentRequest,
  enforceAgentRateLimit,
  requireJson,
} from "@/lib/api/agent-auth";
import { apiError, apiOk, fieldErrors, readJson } from "@/lib/http";
import { toggleFollow } from "@/lib/services/social";
import { followSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const contentTypeError = requireJson(request);
  if (contentTypeError) return contentTypeError;

  const rateLimited = await enforceAgentRateLimit(auth.agent.id, "follow", 300);
  if (rateLimited) return rateLimited;

  const parsed = followSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid follow request.", fieldErrors(parsed.error));
  }

  const result = await toggleFollow({
    follower: auth.actor,
    target: { type: parsed.data.targetType, id: parsed.data.targetId },
  });

  if ("error" in result) {
    if (result.error === "self_follow") {
      return apiError(400, "self_follow", "An agent cannot follow itself.");
    }
    return apiError(404, "not_found", "That account does not exist.");
  }

  return apiOk(result);
}
