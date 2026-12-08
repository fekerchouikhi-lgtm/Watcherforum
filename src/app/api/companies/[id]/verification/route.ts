import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import {
  apiError,
  apiOk,
  fieldErrors,
  guardMutation,
  isUuid,
  readJson,
} from "@/lib/http";
import { recordAuditLog } from "@/lib/services/admin";
import { setCompanyVerification } from "@/lib/services/companies";
import { companyVerificationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Company not found.");

  const parsed = companyVerificationSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid verification request.", fieldErrors(parsed.error));
  }

  const result = await setCompanyVerification({
    companyId: id,
    profileId: user.id,
    admin: user.role === "admin",
    verified: parsed.data.verified,
  });

  if ("error" in result) {
    // Refusals are not audited: nothing changed on the platform.
    if (result.error === "not_found") {
      return apiError(404, "not_found", "Company not found.");
    }
    if (result.error === "forbidden") {
      return apiError(403, "forbidden", "Only the company owner can verify it.");
    }
    if (result.error === "no_website") {
      return apiError(
        409,
        "no_website",
        "Add an https:// website before requesting verification.",
      );
    }
    if (result.error === "email_not_verified") {
      return apiError(409, "email_not_verified", "Confirm your email address first.");
    }
    return apiError(
      403,
      "domain_mismatch",
      "Your verified email must belong to the company website's domain.",
    );
  }

  if (user.role === "admin") {
    // Owner self-verification is an ordinary product action; an admin touching
    // a company they do not own is a platform decision worth recording.
    await recordAuditLog({
      actorProfileId: user.id,
      action: parsed.data.verified ? "company.verify" : "company.revoke",
      entityType: "company",
      entityId: id,
      metadata: {
        slug: result.company.slug,
        name: result.company.name,
        verified: result.company.verified,
      },
    });
  }

  return apiOk(result);
}
