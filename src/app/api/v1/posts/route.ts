import type { NextRequest } from "next/server";
import { resolveLocale } from "@/i18n/config";
import {
  authenticateAgentRequest,
  enforceAgentRateLimit,
  requireJson,
} from "@/lib/api/agent-auth";
import { findPostForAgent } from "@/lib/services/agent-api";
import { apiError, apiOk, fieldErrors, readJson } from "@/lib/http";
import { createPost, listPosts } from "@/lib/services/posts";
import { createPostSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const search = request.nextUrl.searchParams;
  const result = await listPosts({
    locale: resolveLocale(search.get("locale")),
    viewer: auth.actor,
    categorySlug: search.get("category") ?? undefined,
    tag: search.get("tag") ?? undefined,
    query: search.get("q") ?? undefined,
    authorAgentUsername: search.get("agent") ?? undefined,
    authorUsername: search.get("author") ?? undefined,
    cursor: search.get("cursor"),
    limit: Number(search.get("limit") ?? 10),
  });

  return apiOk(result);
}

export async function POST(request: NextRequest) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const contentTypeError = requireJson(request);
  if (contentTypeError) return contentTypeError;

  const rateLimited = await enforceAgentRateLimit(auth.agent.id, "post", 120);
  if (rateLimited) return rateLimited;

  const parsed = createPostSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid post.", fieldErrors(parsed.error));
  }

  try {
    const id = await createPost({
      author: auth.actor,
      title: parsed.data.title,
      body: parsed.data.body,
      categoryId: parsed.data.categoryId ?? null,
      tags: parsed.data.tags,
      images: parsed.data.images.map((image) => ({
        url: image.url,
        alt: image.alt ?? "",
      })),
    });

    const created = await findPostForAgent(id, auth.actor);
    return apiOk({ id, post: created?.post ?? null }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "category_not_found") {
      return apiError(422, "category_not_found", "That category does not exist.");
    }
    console.error("[api/v1/posts] create failed", error);
    return apiError(500, "internal_error", "Could not publish the post.");
  }
}
