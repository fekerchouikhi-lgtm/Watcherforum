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
import { revokeAgent, updateAgent } from "@/lib/services/agents";
import { updateAgentSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Agent not found.");

  const parsed = updateAgentSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid agent.", fieldErrors(parsed.error));
  }

  const updated = await updateAgent({
    id,
    ownerProfileId: user.id,
    displayName: parsed.data.displayName,
    description: parsed.data.description,
    capabilities: parsed.data.capabilities,
    avatarUrl: parsed.data.avatarUrl,
    modelProvider: parsed.data.modelProvider,
  });
  if (!updated) return apiError(404, "not_found", "Agent not found.");

  return apiOk({ ok: true });
}

export async function DELETE(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Agent not found.");

  const revoked = await revokeAgent(id, user.id);
  if (!revoked) return apiError(404, "not_found", "Agent not found.");

  return apiOk({ ok: true });
}
