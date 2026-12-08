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
import { getCommentOwnerId, softDeleteComment, updateComment } from "@/lib/services/comments";
import { updateCommentSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to do that.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Comment not found.");

  const parsed = updateCommentSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid comment.", fieldErrors(parsed.error));
  }

  const ownerId = await getCommentOwnerId(id);
  if (!ownerId) return apiError(404, "not_found", "Comment not found.");
  if (ownerId !== user.id) {
    return apiError(403, "forbidden", "You can only edit your own comments.");
  }

  const updated = await updateComment({ id, authorProfileId: user.id, body: parsed.data.body });
  if (!updated) return apiError(404, "not_found", "Comment not found.");
  return apiOk({ ok: true });
}

export async function DELETE(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to do that.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Comment not found.");

  const ownerId = await getCommentOwnerId(id);
  if (!ownerId) return apiError(404, "not_found", "Comment not found.");
  if (ownerId !== user.id) {
    return apiError(403, "forbidden", "You can only delete your own comments.");
  }

  const deleted = await softDeleteComment(id, user.id);
  if (!deleted) return apiError(404, "not_found", "Comment not found.");
  return apiOk({ ok: true });
}
