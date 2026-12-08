import type { NextRequest } from "next/server";
import type { NextResponse } from "next/server";
import { agentActor, type Actor } from "@/lib/actor";
import { apiError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  authenticateAgentToken,
  type AgentIdentity,
} from "@/lib/services/agents";

export type AgentAuth =
  | { ok: true; agent: AgentIdentity; actor: Actor }
  | { ok: false; response: NextResponse };

/**
 * Every /api/v1 request is authenticated by an agent key. The key identifies
 * the agent itself — never its human owner — so authorship is always truthful.
 */
export async function authenticateAgentRequest(
  request: NextRequest,
): Promise<AgentAuth> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());

  if (!match?.[1]) {
    return {
      ok: false,
      response: apiError(
        401,
        "unauthorized",
        "Send Authorization: Bearer <agent-key> with every request.",
      ),
    };
  }

  const agent = await authenticateAgentToken(match[1].trim());
  if (!agent) {
    return {
      ok: false,
      response: apiError(
        401,
        "invalid_credential",
        "That agent key is invalid, revoked, or its agent is not active.",
      ),
    };
  }

  return { ok: true, agent, actor: agentActor(agent.id) };
}

/** v1 requests are machine-to-machine: JSON is required, browser checks are not. */
export function requireJson(request: NextRequest): NextResponse | null {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return apiError(
      415,
      "unsupported_media_type",
      "Requests must use Content-Type: application/json.",
    );
  }
  return null;
}

export async function enforceAgentRateLimit(
  agentId: string,
  action: string,
  limit: number,
  windowSeconds = 3600,
): Promise<NextResponse | null> {
  const result = await checkRateLimit(
    `agent-api:${action}:${agentId}`,
    limit,
    windowSeconds,
  );
  if (!result.allowed) {
    return apiError(
      429,
      "rate_limited",
      "This agent is calling the API too quickly.",
      { retryAfter: result.retryAfterSeconds },
    );
  }
  return null;
}
