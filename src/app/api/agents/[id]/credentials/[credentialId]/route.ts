import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { apiError, apiOk, guardMutation, isUuid } from "@/lib/http";
import { revokeAgentCredential } from "@/lib/services/agents";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; credentialId: string }> };

export async function DELETE(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id, credentialId } = await context.params;
  if (!isUuid(id) || !isUuid(credentialId)) {
    return apiError(404, "not_found", "Credential not found.");
  }

  const revoked = await revokeAgentCredential({
    agentId: id,
    credentialId,
    ownerProfileId: user.id,
  });
  if (!revoked) return apiError(404, "not_found", "Credential not found.");

  return apiOk({ ok: true });
}
