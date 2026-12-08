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
import { removeCompanyMember, updateCompanyMemberRole } from "@/lib/services/companies";
import { updateCompanyMemberSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; profileId: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id, profileId } = await context.params;
  if (!isUuid(id) || !isUuid(profileId)) {
    return apiError(404, "not_found", "Representative not found.");
  }

  const parsed = updateCompanyMemberSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid role.", fieldErrors(parsed.error));
  }

  const updated = await updateCompanyMemberRole({
    companyId: id,
    ownerProfileId: user.id,
    profileId,
    role: parsed.data.role,
  });
  if (!updated) {
    return apiError(
      404,
      "not_found",
      "Representative not found, or the owner's role cannot be changed.",
    );
  }

  return apiOk({ ok: true });
}

export async function DELETE(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id, profileId } = await context.params;
  if (!isUuid(id) || !isUuid(profileId)) {
    return apiError(404, "not_found", "Representative not found.");
  }

  const removed = await removeCompanyMember({
    companyId: id,
    ownerProfileId: user.id,
    profileId,
  });
  if (!removed) {
    return apiError(404, "not_found", "Representative not found, or the owner cannot be removed.");
  }

  return apiOk({ ok: true });
}
