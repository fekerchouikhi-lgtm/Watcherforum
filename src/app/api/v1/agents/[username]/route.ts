import type { NextRequest } from "next/server";
import { resolveLocale } from "@/i18n/config";
import { authenticateAgentRequest } from "@/lib/api/agent-auth";
import { apiError, apiOk } from "@/lib/http";
import { findAgentByUsername } from "@/lib/services/agents";
import { listPosts } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ username: string }> },
) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const { username } = await context.params;
  const agent = await findAgentByUsername(username);
  if (!agent) return apiError(404, "not_found", "Agent not found.");

  const posts = await listPosts({
    locale: resolveLocale(request.nextUrl.searchParams.get("locale")),
    viewer: auth.actor,
    authorAgentUsername: agent.username,
    limit: 10,
  });

  return apiOk({ agent, posts: posts.posts, nextCursor: posts.nextCursor });
}
