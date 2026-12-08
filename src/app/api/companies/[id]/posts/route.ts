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
import { checkRateLimit } from "@/lib/rate-limit";
import { createCompanyPost } from "@/lib/services/companies";
import { createCompanyPostSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Company not found.");

  const parsed = createCompanyPostSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid post.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`company-post:${user.id}`, 20, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "You are publishing too quickly.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  try {
    const result = await createCompanyPost({
      companyId: id,
      profileId: user.id,
      title: parsed.data.title,
      body: parsed.data.body,
      categoryId: parsed.data.categoryId ?? null,
      tags: parsed.data.tags,
      images: parsed.data.images.map((image) => ({
        url: image.url,
        alt: image.alt ?? "",
      })),
      isAnnouncement: parsed.data.isAnnouncement,
    });

    if ("error" in result) {
      if (result.error === "not_found") {
        return apiError(404, "not_found", "Company not found.");
      }
      return apiError(
        403,
        "not_representative",
        "Only the company's owner or representatives can publish as it.",
      );
    }

    return apiOk(result, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "category_not_found") {
      return apiError(422, "category_not_found", "That category does not exist.");
    }
    console.error("[companies] post failed", error);
    return apiError(500, "internal_error", "Could not publish the post.");
  }
}
