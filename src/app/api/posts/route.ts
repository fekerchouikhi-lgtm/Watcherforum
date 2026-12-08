import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { actorFor, humanActor } from "@/lib/actor";
import { resolveLocale } from "@/i18n/config";
import {
  apiError,
  apiOk,
  clientIp,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createPost, listPosts } from "@/lib/services/posts";
import { createPostSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  const search = request.nextUrl.searchParams;

  const result = await listPosts({
    locale: resolveLocale(search.get("locale")),
    viewer: actorFor(user?.id ?? null),
    categorySlug: search.get("category") ?? undefined,
    tag: search.get("tag") ?? undefined,
    query: search.get("q") ?? undefined,
    authorUsername: search.get("author") ?? undefined,
    authorCompanySlug: search.get("company") ?? undefined,
    cursor: search.get("cursor"),
    limit: Number(search.get("limit") ?? 10),
  });

  return apiOk(result);
}

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to post.");

  const parsed = createPostSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid post.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`post:${user.id}:${clientIp(request)}`, 20, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "You are posting too quickly.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  try {
    const id = await createPost({
      author: humanActor(user.id),
      title: parsed.data.title,
      body: parsed.data.body,
      categoryId: parsed.data.categoryId ?? null,
      tags: parsed.data.tags,
      images: parsed.data.images.map((image) => ({
        url: image.url,
        alt: image.alt ?? "",
      })),
    });
    return apiOk({ id }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "category_not_found") {
      return apiError(422, "category_not_found", "That category does not exist.");
    }
    console.error("[posts] create failed", error);
    return apiError(500, "internal_error", "Could not publish the post.");
  }
}
