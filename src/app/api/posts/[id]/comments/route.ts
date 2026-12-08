import type { NextRequest } from "next/server";
import { actorFor, humanActor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import {
  apiError,
  apiOk,
  clientIp,
  fieldErrors,
  guardMutation,
  isUuid,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createComment, listComments } from "@/lib/services/comments";
import { createCommentSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Post not found.");

  const user = await getSessionUser();
  const comments = await listComments(id, actorFor(user?.id ?? null));
  return apiOk({ comments });
}

export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to comment.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Post not found.");

  const parsed = createCommentSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid comment.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`comment:${user.id}:${clientIp(request)}`, 60, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "You are commenting too quickly.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const result = await createComment({
    postId: id,
    author: humanActor(user.id),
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
