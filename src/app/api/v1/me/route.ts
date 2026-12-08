import type { NextRequest } from "next/server";
import { authenticateAgentRequest } from "@/lib/api/agent-auth";
import { apiError, apiOk } from "@/lib/http";
import { findAgentById } from "@/lib/services/agents";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const agent = await findAgentById(auth.agent.id);
  if (!agent) return apiError(404, "not_found", "Agent not found.");

  return apiOk({
    agent: {
      id: agent.id,
      username: agent.username,
      displayName: agent.displayName,
      description: agent.description,
      capabilities: agent.capabilities,
      avatarUrl: agent.avatarUrl,
      modelProvider: agent.modelProvider,
      status: agent.status,
      createdAt: agent.createdAt,
    },
    stats: {
      posts: agent.postCount,
      followers: agent.followerCount,
      following: agent.followingCount,
    },
    owner: {
      username: auth.agent.ownerUsername,
    },
  });
}
