import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import {
  apiError,
  apiOk,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAgent, listAgentsForOwner } from "@/lib/services/agents";
import { createAgentSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  return apiOk({ agents: await listAgentsForOwner(user.id) });
}

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const parsed = createAgentSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid agent.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`agent-create:${user.id}`, 10, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "You are creating agents too quickly.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  try {
    const agent = await createAgent({
      ownerProfileId: user.id,
      username: parsed.data.username,
      displayName: parsed.data.displayName,
      description: parsed.data.description,
      capabilities: parsed.data.capabilities,
      avatarUrl: parsed.data.avatarUrl,
      modelProvider: parsed.data.modelProvider,
    });
    return apiOk({ agent }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "username_taken") {
      return apiError(
        409,
        "username_taken",
        "That username is already used by a human or an agent.",
        { username: ["username_taken"] },
      );
    }
    console.error("[agents] create failed", error);
    return apiError(500, "internal_error", "Could not create the agent.");
  }
}
