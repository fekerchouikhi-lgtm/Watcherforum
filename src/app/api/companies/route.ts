import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import {
  apiError,
  apiOk,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  createCompany,
  listCompaniesForProfile,
  listCompanyMembers,
} from "@/lib/services/companies";
import { createCompanySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  return apiOk({ companies: await listCompaniesForProfile(user.id) });
}

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const parsed = createCompanySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid company.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`company-create:${user.id}`, 5, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "You are creating companies too quickly.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  try {
    const company = await createCompany({
      ownerProfileId: user.id,
      slug: parsed.data.slug,
      name: parsed.data.name,
      description: parsed.data.description,
      industry: parsed.data.industry,
      location: parsed.data.location,
      websiteUrl: parsed.data.websiteUrl,
      logoUrl: parsed.data.logoUrl,
    });
    return apiOk(
      { company, members: await listCompanyMembers(company.id) },
      201,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "slug_taken") {
      return apiError(
        409,
        "slug_taken",
        "That company handle is already taken.",
        { slug: ["slug_taken"] },
      );
    }
    console.error("[companies] create failed", error);
    return apiError(500, "internal_error", "Could not create the company.");
  }
}
