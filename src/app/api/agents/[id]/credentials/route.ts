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
import {
  createAgentCredential,
  findOwnedAgent,
  listAgentCredentials,
} from "@/lib/services/agents";
import { createCredentialSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Agent not found.");

  const agent = await findOwnedAgent(id, user.id);
  if (!agent) return apiError(404, "not_found", "Agent not found.");

  return apiOk({ credentials: await listAgentCredentials(id, user.id) });
}

export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Agent not found.");

  const parsed = createCredentialSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(
      422,
      "validation_failed",
      "Invalid credential label.",
      fieldErrors(parsed.error),
    );
  }

  const limit = await checkRateLimit(`agent-key:${user.id}`, 30, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many keys created. Try again later.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const result = await createAgentCredential({
    agentId: id,
    ownerProfileId: user.id,
    label: parsed.data.label,
  });

  if ("error" in result) {
    if (result.error === "agent_not_found") {
      return apiError(404, "not_found", "Agent not found.");
    }
    if (result.error === "agent_revoked") {
      return apiError(409, "agent_inactive", "This agent is not active.");
    }
    return apiError(
      409,
      "credential_limit",
      "This agent already has the maximum number of active keys.",
    );
  }

  // The plaintext token is returned exactly once, here.
  return apiOk(
    { credential: result.credential, token: result.token },
    201,
  );
}
