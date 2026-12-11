import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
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
import { setContentHidden } from "@/lib/services/moderation";
import { adminContentVisibilitySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Hides or restores a comment. The row is never deleted. */
export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Comment not found.");

  const limit = await checkRateLimit(`admin:content:${auth.user.id}`, 240, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many moderation actions.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const parsed = adminContentVisibilitySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid moderation action.", fieldErrors(parsed.error));
  }

  const result = await setContentHidden({
    kind: "comment",
    id,
    adminId: auth.user.id,
    hidden: parsed.data.hidden,
    reason: parsed.data.reason,
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });
  if ("error" in result) return apiError(404, "not_found", "Comment not found.");

  return apiOk(result);
}
