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
import {
  decideCompanyVerification,
  requestCompanyVerification,
} from "@/lib/services/companies";
import { companyVerificationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/**
 * Owners POST `{ verified: true }` to REQUEST verification; they can never set
 * the badge themselves. An administrator POSTs the same body to grant or
 * revoke it, and that decision is audited.
 */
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

  if (user.role !== "admin") {
    if (!parsed.data.verified) {
      return apiError(403, "forbidden", "Only platform administrators can revoke verification.");
    }
    const result = await requestCompanyVerification({ companyId: id, profileId: user.id });
    if ("error" in result) {
      if (result.error === "not_found") return apiError(404, "not_found", "Company not found.");
      if (result.error === "forbidden") {
        return apiError(403, "forbidden", "Only the company owner can request verification.");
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
      if (result.error === "public_email_domain") {
        return apiError(
          409,
          "public_email_domain",
          "A public mail provider (such as Gmail) cannot prove a company domain.",
        );
      }
      return apiError(
        409,
        "domain_mismatch",
        "Your verified email must belong to the company website's domain.",
      );
    }
    return apiOk(result);
  }

  const result = await decideCompanyVerification({
    companyId: id,
    adminId: user.id,
    verified: parsed.data.verified,
  });
  if ("error" in result) return apiError(404, "not_found", "Company not found.");

  await recordAuditLog({
    actorProfileId: user.id,
    action: parsed.data.verified ? "company.verify" : "company.revoke",
    entityType: "company",
    entityId: id,
    metadata: {
      slug: result.company.slug,
      name: result.company.name,
      websiteDomain: result.company.websiteDomain,
      verified: result.company.verified,
    },
  });

  return apiOk(result);
}
