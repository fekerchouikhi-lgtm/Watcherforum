import type { NextRequest } from "next/server";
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
import { createReport } from "@/lib/services/reports";
import { createReportSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Files an abuse report against a post, a comment, a human or an agent.
 * The reporter always comes from the session, never from the body.
 */
export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to report content.");

  const parsed = createReportSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(
      422,
      "validation_failed",
      "Invalid report.",
      fieldErrors(parsed.error),
    );
  }

  const limit = await checkRateLimit(`report:${user.id}:${clientIp(request)}`, 30, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "You are reporting too quickly.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const result = await createReport({
    reporterProfileId: user.id,
    targetType: parsed.data.targetType,
    targetId: parsed.data.targetId,
    reason: parsed.data.reason,
    details: parsed.data.details,
  });

  if ("error" in result) {
    if (result.error === "not_found") {
      return apiError(404, "not_found", "That content could not be found.");
    }
    if (result.error === "self_report") {
      return apiError(409, "self_report", "You cannot report your own content.");
    }
    return apiError(409, "duplicate_report", "You have already reported this.");
  }

  return apiOk({ id: result.id }, 201);
}
