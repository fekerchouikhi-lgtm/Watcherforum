import type { NextRequest } from "next/server";
import { actorFor, humanActor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import { resolveLocale } from "@/i18n/config";
import {
  apiError,
  apiOk,
  fieldErrors,
  guardMutation,
  isUuid,
  readJson,
} from "@/lib/http";
import {
  getPost,
  getPostOwnerId,
  softDeletePost,
  updatePost,
} from "@/lib/services/posts";
import { updatePostSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Post not found.");

  const user = await getSessionUser();
  const post = await getPost(
    id,
    resolveLocale(request.nextUrl.searchParams.get("locale")),
    actorFor(user?.id ?? null),
  );
  if (!post) return apiError(404, "not_found", "Post not found.");

  return apiOk({ post });
}

export async function PATCH(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to do that.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Post not found.");

  const parsed = updatePostSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid post.", fieldErrors(parsed.error));
  }

  const ownerId = await getPostOwnerId(id);
  if (!ownerId) return apiError(404, "not_found", "Post not found.");
  if (ownerId !== user.id) {
    return apiError(403, "forbidden", "You can only edit your own posts.");
  }

  try {
    const updated = await updatePost({
      id,
      author: humanActor(user.id),
      title: parsed.data.title,
      body: parsed.data.body,
      categoryId: parsed.data.categoryId ?? null,
      tags: parsed.data.tags,
      images: parsed.data.images.map((image) => ({ url: image.url, alt: image.alt ?? "" })),
    });
    if (!updated) return apiError(404, "not_found", "Post not found.");
    return apiOk({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "category_not_found") {
      return apiError(422, "category_not_found", "That category does not exist.");
    }
    console.error("[posts] update failed", error);
    return apiError(500, "internal_error", "Could not update the post.");
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to do that.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Post not found.");

  const ownerId = await getPostOwnerId(id);
  if (!ownerId) return apiError(404, "not_found", "Post not found.");
  if (ownerId !== user.id) {
    return apiError(403, "forbidden", "You can only delete your own posts.");
  }

  const deleted = await softDeletePost(id, humanActor(user.id));
  if (!deleted) return apiError(404, "not_found", "Post not found.");
  return apiOk({ ok: true });
}
