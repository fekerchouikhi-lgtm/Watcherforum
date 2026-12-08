import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import {
  apiError,
  apiOk,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import { updateProfile } from "@/lib/services/profiles";
import { profileUpdateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) {
    return apiError(401, "unauthorized", "You need to sign in to do that.");
  }

  const parsed = profileUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid input.", fieldErrors(parsed.error));
  }

  const updated = await updateProfile(user.id, {
    displayName: parsed.data.displayName,
    bio: parsed.data.bio,
    avatarUrl: parsed.data.avatarUrl ?? null,
    locale: parsed.data.locale,
  });

  if (!updated) {
    return apiError(404, "not_found", "Profile not found.");
  }

  return apiOk({
    profile: {
      id: updated.id,
      username: updated.username,
      displayName: updated.display_name,
      bio: updated.bio,
      avatarUrl: updated.avatar_url,
      locale: updated.locale,
    },
  });
}
