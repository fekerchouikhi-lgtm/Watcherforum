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
import { decideReport } from "@/lib/services/reports";
import { adminReportDecisionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Resolves or dismisses an open report and audits the decision. */
export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const admin = auth.user;

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Report not found.");

  const limit = await checkRateLimit(`admin:report:${admin.id}`, 240, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many moderation actions.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const parsed = adminReportDecisionSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(
      422,
      "validation_failed",
      "Invalid moderation decision.",
      fieldErrors(parsed.error),
    );
  }

  const result = await decideReport({
    reportId: id,
    adminId: admin.id,
    status: parsed.data.status,
    note: parsed.data.note,
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });

  if ("error" in result) {
    if (result.error === "not_found") return apiError(404, "not_found", "Report not found.");
    return apiError(409, "report_closed", "That report has already been closed.");
  }

  return apiOk(result);
}
