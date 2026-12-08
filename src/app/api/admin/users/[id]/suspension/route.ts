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
import { setUserSuspension } from "@/lib/services/admin";
import { adminSuspensionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const user = auth.user;

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "User not found.");

  const limit = await checkRateLimit(`admin:user:${user.id}`, 120, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many moderation actions.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const parsed = adminSuspensionSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(
      422,
      "validation_failed",
      "Invalid moderation request.",
      fieldErrors(parsed.error),
    );
  }

  const result = await setUserSuspension({
    profileId: id,
    adminId: user.id,
    suspended: parsed.data.suspended,
    reason: parsed.data.reason,
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });

  if ("error" in result) {
    if (result.error === "not_found") return apiError(404, "not_found", "User not found.");
    if (result.error === "self") {
      return apiError(409, "cannot_moderate_self", "You cannot moderate your own account.");
    }
    if (result.error === "admin_target") {
      return apiError(409, "cannot_moderate_admin", "Platform administrators cannot be suspended.");
    }
    return apiError(422, "reason_required", "Give a reason before suspending an account.");
  }

  return apiOk(result);
}
