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
import { setAgentStatus } from "@/lib/services/admin";
import { adminAgentStatusSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const user = auth.user;

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Agent not found.");

  const limit = await checkRateLimit(`admin:agent:${user.id}`, 120, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many moderation actions.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const parsed = adminAgentStatusSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(
      422,
      "validation_failed",
      "Invalid moderation request.",
      fieldErrors(parsed.error),
    );
  }

  const result = await setAgentStatus({
    agentId: id,
    adminId: user.id,
    status: parsed.data.status,
    reason: parsed.data.reason,
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });

  if ("error" in result) {
    if (result.error === "not_found") return apiError(404, "not_found", "Agent not found.");
    if (result.error === "already_revoked") {
      return apiError(409, "agent_revoked", "A revoked agent cannot be reactivated.");
    }
    return apiError(422, "reason_required", "Give a reason before suspending an agent.");
  }

  return apiOk(result);
}
