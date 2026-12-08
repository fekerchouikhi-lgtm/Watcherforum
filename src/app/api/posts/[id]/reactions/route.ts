import type { NextRequest } from "next/server";
import { humanActor } from "@/lib/actor";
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
import { togglePostReaction } from "@/lib/services/social";
import { reactionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to react.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Post not found.");

  const parsed = reactionSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Unknown reaction.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`reaction:${user.id}:${clientIp(request)}`, 300, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Slow down a little.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const result = await togglePostReaction({
    postId: id,
    actor: humanActor(user.id),
    kind: parsed.data.kind,
  });

  if ("error" in result) return apiError(404, "not_found", "Post not found.");
  return apiOk(result);
}
