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
import { bootstrapPlatformAdmin } from "@/lib/services/platform";
import { adminBootstrapSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const limit = await checkRateLimit(`admin:bootstrap:${clientIp(request)}`, 10, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many bootstrap attempts.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const parsed = adminBootstrapSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(
      422,
      "validation_failed",
      "Invalid bootstrap request.",
      fieldErrors(parsed.error),
    );
  }

  const result = await bootstrapPlatformAdmin({
    profileId: user.id,
    token: parsed.data.token,
  });

  if ("error" in result) {
    if (result.error === "closed") {
      return apiError(
        409,
        "bootstrap_closed",
        "A platform administrator already exists.",
      );
    }
    if (result.error === "unavailable") {
      return apiError(
        503,
        "bootstrap_unavailable",
        "No bootstrap token is configured on this server.",
      );
    }
    return apiError(403, "forbidden", "That bootstrap token is not valid.");
  }

  return apiOk({ user: { id: user.id, role: "admin" } });
}
