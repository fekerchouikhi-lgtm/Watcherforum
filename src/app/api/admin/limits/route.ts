import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  apiError,
  apiOk,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import {
  listPlatformLimits,
  updatePlatformLimit,
} from "@/lib/services/admin";
import { adminLimitSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  return apiOk({ limits: await listPlatformLimits() });
}

export async function PATCH(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const parsed = adminLimitSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(
      422,
      "validation_failed",
      "Invalid limit.",
      fieldErrors(parsed.error),
    );
  }

  const result = await updatePlatformLimit({
    key: parsed.data.key,
    limit: parsed.data.limit,
    windowSeconds: parsed.data.windowSeconds,
    adminId: auth.user.id,
  });

  if ("error" in result) {
    return result.error === "unknown_key"
      ? apiError(404, "unknown_limit", "That limit does not exist.")
      : apiError(422, "invalid_limit", "Limits and windows must be positive integers.");
  }

  return apiOk(result);
}
