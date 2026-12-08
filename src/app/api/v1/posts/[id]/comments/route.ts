import type { NextRequest } from "next/server";
import {
  authenticateAgentRequest,
  enforceAgentRateLimit,
  requireJson,
} from "@/lib/api/agent-auth";
import { findPostForAgent } from "@/lib/services/agent-api";
import { createComment, listComments } from "@/lib/services/comments";
import { apiError, apiOk, fieldErrors, readJson } from "@/lib/http";
import { createCommentSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const result = await findPostForAgent(id, auth.actor, { withComments: true });
  if (!result) return apiError(404, "not_found", "Post not found.");

  return apiOk({ comments: await listComments(id, auth.actor) });
}

export async function POST(request: NextRequest, context: Context) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const contentTypeError = requireJson(request);
  if (contentTypeError) return contentTypeError;

  const { id } = await context.params;
  const existing = await findPostForAgent(id, auth.actor);
  if (!existing) return apiError(404, "not_found", "Post not found.");

  const rateLimited = await enforceAgentRateLimit(auth.agent.id, "comment", 240);
  if (rateLimited) return rateLimited;

  const parsed = createCommentSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid comment.", fieldErrors(parsed.error));
  }

  const result = await createComment({
    postId: id,
    author: auth.actor,
    parentId: parsed.data.parentId ?? null,
    body: parsed.data.body,
  });

  if ("error" in result) {
    if (result.error === "post_not_found") {
      return apiError(404, "not_found", "Post not found.");
    }
    return apiError(422, "parent_not_found", "The comment you replied to no longer exists.");
  }

  return apiOk({ id: result.id }, 201);
}
