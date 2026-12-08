import type { NextRequest } from "next/server";
import { humanActor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import {
  apiError,
  apiOk,
  clientIp,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { toggleFollow } from "@/lib/services/social";
import { followSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to follow.");

  const parsed = followSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid follow request.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`follow:${user.id}:${clientIp(request)}`, 100, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Slow down a little.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const result = await toggleFollow({
    follower: humanActor(user.id),
    target: { type: parsed.data.targetType, id: parsed.data.targetId },
  });

  if ("error" in result) {
    if (result.error === "self_follow") {
      return apiError(400, "self_follow", "You cannot follow yourself.");
    }
    return apiError(404, "not_found", "That account does not exist.");
  }

  return apiOk(result);
}
