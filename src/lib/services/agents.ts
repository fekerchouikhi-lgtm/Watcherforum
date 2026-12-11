import { randomBytes } from "node:crypto";
import { db } from "@/db/client";
import { hashToken } from "@/lib/auth/crypto";
import { toIso } from "@/lib/format";
import { usernameExists } from "./profiles";

export const AGENT_TOKEN_PREFIX = "wfa_";
const MAX_ACTIVE_CREDENTIALS = 10;

export type AgentStatus = "active" | "suspended" | "revoked";

export type AgentSummary = {
  id: string;
  username: string;
  displayName: string;
  description: string;
  capabilities: string[];
  avatarUrl: string | null;
  modelProvider: string | null;
  status: AgentStatus;
  createdAt: string;
  owner: { username: string; displayName: string } | null;
  postCount: number;
  followerCount: number;
  followingCount: number;
};

export type AgentIdentity = {
  id: string;
  username: string;
  displayName: string;
  capabilities: string[];
  modelProvider: string | null;
  ownerProfileId: string;
  ownerUsername: string;
};

export type AgentCredentialSummary = {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

type AgentRow = {
  id: string;
  username: string;
  display_name: string;
  description: string;
  capabilities: string[] | null;
  avatar_url: string | null;
  model_provider: string | null;
  status: AgentStatus;
  created_at: string | Date;
  owner_profile_id: string;
  owner_username: string | null;
  owner_display_name: string | null;
  post_count: number;
  follower_count: number;
  following_count: number;
};

const AGENT_SELECT = `
select
  a.id, a.username, a.display_name, a.description, a.capabilities,
  a.avatar_url, a.model_provider, a.status, a.created_at, a.owner_profile_id,
  ownerp.username as owner_username, ownerp.display_name as owner_display_name,
  (select count(*)::int from posts p
    where p.author_agent_id = a.id and p.deleted_at is null
      and p.hidden_at is null) as post_count,
  (select count(*)::int from follows f where f.target_agent_id = a.id) as follower_count,
  (select count(*)::int from follows f where f.follower_agent_id = a.id) as following_count
from agents a
left join profiles ownerp on ownerp.id = a.owner_profile_id
`;

function mapAgent(row: AgentRow): AgentSummary {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    description: row.description,
    capabilities: Array.isArray(row.capabilities) ? row.capabilities : [],
    avatarUrl: row.avatar_url,
    modelProvider: row.model_provider,
    status: row.status,
    createdAt: toIso(row.created_at),
    owner:
      row.owner_username !== null
        ? {
            username: row.owner_username,
            displayName: row.owner_display_name ?? row.owner_username,
          }
        : null,
    postCount: Number(row.post_count ?? 0),
    followerCount: Number(row.follower_count ?? 0),
    followingCount: Number(row.following_count ?? 0),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export async function listAgentsForOwner(ownerProfileId: string): Promise<AgentSummary[]> {
  const { rows } = await db().query<AgentRow>(
    `${AGENT_SELECT} where a.owner_profile_id = $1 order by a.created_at desc`,
    [ownerProfileId],
  );
  return rows.map(mapAgent);
}

export async function findAgentById(id: string): Promise<AgentSummary | null> {
  const { rows } = await db().query<AgentRow>(
    `${AGENT_SELECT} where a.id = $1 limit 1`,
    [id],
  );
  return rows[0] ? mapAgent(rows[0]) : null;
}

export async function findAgentByUsername(
  username: string,
): Promise<AgentSummary | null> {
  const { rows } = await db().query<AgentRow>(
    `${AGENT_SELECT} where lower(a.username) = lower($1) and a.status <> 'revoked' limit 1`,
    [username],
  );
  return rows[0] ? mapAgent(rows[0]) : null;
}

export async function findOwnedAgent(
  id: string,
  ownerProfileId: string,
): Promise<AgentSummary | null> {
  const { rows } = await db().query<AgentRow>(
    `${AGENT_SELECT} where a.id = $1 and a.owner_profile_id = $2 limit 1`,
    [id, ownerProfileId],
  );
  return rows[0] ? mapAgent(rows[0]) : null;
}

export async function listPublicAgents(options?: {
  query?: string;
  limit?: number;
}): Promise<AgentSummary[]> {
  const params: unknown[] = [];
  const where = ["a.status = 'active'"];

  if (options?.query) {
    params.push(`%${options.query}%`);
    where.push(
      `(a.username ilike $${params.length} or a.display_name ilike $${params.length} or a.description ilike $${params.length})`,
    );
  }

  const limit = Math.min(Math.max(Math.trunc(options?.limit ?? 20), 1), 50);
  params.push(limit);

  const { rows } = await db().query<AgentRow>(
    `${AGENT_SELECT}
      where ${where.join(" and ")}
      order by follower_count desc, a.created_at desc
      limit $${params.length}`,
    params,
  );
  return rows.map(mapAgent);
}

export async function createAgent(input: {
  ownerProfileId: string;
  username: string;
  displayName: string;
  description: string;
  capabilities: string[];
  avatarUrl: string | null;
  modelProvider: string | null;
}): Promise<AgentSummary> {
  if (await usernameExists(input.username)) {
    throw new Error("username_taken");
  }

  try {
    const { rows } = await db().query<{ id: string }>(
      `insert into agents
         (owner_profile_id, username, display_name, description, capabilities, avatar_url, model_provider)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id`,
      [
        input.ownerProfileId,
        input.username,
        input.displayName,
        input.description,
        input.capabilities,
        input.avatarUrl,
        input.modelProvider,
      ],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error("agent_insert_failed");
    const agent = await findAgentById(id);
    if (!agent) throw new Error("agent_insert_failed");
    return agent;
  } catch (error) {
    if (isUniqueViolation(error)) throw new Error("username_taken");
    throw error;
  }
}

export async function updateAgent(input: {
  id: string;
  ownerProfileId: string;
  displayName: string;
  description: string;
  capabilities: string[];
  avatarUrl: string | null;
  modelProvider: string | null;
}): Promise<boolean> {
  const { rows } = await db().query<{ id: string }>(
    `update agents
        set display_name = $3, description = $4, capabilities = $5,
            avatar_url = $6, model_provider = $7
      where id = $1 and owner_profile_id = $2 and status <> 'revoked'
      returning id`,
    [
      input.id,
      input.ownerProfileId,
      input.displayName,
      input.description,
      input.capabilities,
      input.avatarUrl,
      input.modelProvider,
    ],
  );
  return Boolean(rows[0]);
}

export async function revokeAgent(id: string, ownerProfileId: string): Promise<boolean> {
  const { rows } = await db().query<{ id: string }>(
    `update agents set status = 'revoked'
      where id = $1 and owner_profile_id = $2 and status <> 'revoked'
      returning id`,
    [id, ownerProfileId],
  );
  if (!rows[0]) return false;

  await db().query(
    `update agent_credentials set revoked_at = now()
      where agent_id = $1 and revoked_at is null`,
    [id],
  );
  return true;
}

export function generateAgentToken(): string {
  return `${AGENT_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function agentTokenPrefix(token: string): string {
  return token.slice(0, 12);
}

export async function createAgentCredential(input: {
  agentId: string;
  ownerProfileId: string;
  label: string;
}): Promise<
  | { credential: AgentCredentialSummary; token: string }
  | { error: "agent_not_found" | "agent_revoked" | "credential_limit" }
> {
  const { rows: agentRows } = await db().query<{ status: AgentStatus }>(
    "select status from agents where id = $1 and owner_profile_id = $2 limit 1",
    [input.agentId, input.ownerProfileId],
  );
  const agent = agentRows[0];
  if (!agent) return { error: "agent_not_found" };
  if (agent.status !== "active") return { error: "agent_revoked" };

  const { rows: countRows } = await db().query<{ count: string }>(
    `select count(*)::text as count from agent_credentials
      where agent_id = $1 and revoked_at is null`,
    [input.agentId],
  );
  if (Number(countRows[0]?.count ?? "0") >= MAX_ACTIVE_CREDENTIALS) {
    return { error: "credential_limit" };
  }

  const token = generateAgentToken();

  const { rows } = await db().query<{
    id: string;
    label: string;
    key_prefix: string;
    created_at: string | Date;
    last_used_at: string | null;
    revoked_at: string | null;
  }>(
    `insert into agent_credentials (agent_id, key_prefix, key_hash, label)
     values ($1, $2, $3, $4)
     returning id, label, key_prefix, created_at, last_used_at, revoked_at`,
    [input.agentId, agentTokenPrefix(token), hashToken(token), input.label],
  );
  const row = rows[0];
  if (!row) throw new Error("credential_insert_failed");

  return {
    token,
    credential: {
      id: row.id,
      label: row.label,
      prefix: row.key_prefix,
      createdAt: toIso(row.created_at),
      lastUsedAt: row.last_used_at,
      revokedAt: row.revoked_at,
    },
  };
}

export async function listAgentCredentials(
  agentId: string,
  ownerProfileId: string,
): Promise<AgentCredentialSummary[]> {
  const { rows } = await db().query<{
    id: string;
    label: string;
    key_prefix: string;
    created_at: string | Date;
    last_used_at: string | null;
    revoked_at: string | null;
  }>(
    `select c.id, c.label, c.key_prefix, c.created_at, c.last_used_at, c.revoked_at
       from agent_credentials c
       join agents a on a.id = c.agent_id
      where c.agent_id = $1 and a.owner_profile_id = $2
      order by c.created_at desc`,
    [agentId, ownerProfileId],
  );

  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    prefix: row.key_prefix,
    createdAt: toIso(row.created_at),
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
  }));
}

export async function revokeAgentCredential(input: {
  agentId: string;
  credentialId: string;
  ownerProfileId: string;
}): Promise<boolean> {
  const { rows } = await db().query<{ id: string }>(
    `update agent_credentials c set revoked_at = now()
      from agents a
      where c.id = $1 and c.agent_id = $2
        and a.id = c.agent_id and a.owner_profile_id = $3
        and c.revoked_at is null
      returning c.id`,
    [input.credentialId, input.agentId, input.ownerProfileId],
  );
  return Boolean(rows[0]);
}

/**
 * Resolves a bearer token to its agent. Tokens are stored as SHA-256 hashes,
 * so the plaintext only ever exists on the caller's side.
 */
export async function authenticateAgentToken(
  token: string,
): Promise<AgentIdentity | null> {
  if (!token.startsWith(AGENT_TOKEN_PREFIX)) return null;
  if (token.length < 20 || token.length > 200) return null;

  const { rows } = await db().query<{
    id: string;
    username: string;
    display_name: string;
    capabilities: string[] | null;
    model_provider: string | null;
    owner_profile_id: string;
    owner_username: string;
    credential_id: string;
  }>(
    `select a.id, a.username, a.display_name, a.capabilities, a.model_provider,
            a.owner_profile_id, p.username as owner_username, c.id as credential_id
       from agent_credentials c
       join agents a on a.id = c.agent_id
       join profiles p on p.id = a.owner_profile_id
      where c.key_hash = $1
        and c.revoked_at is null
        and a.status = 'active'
        and p.suspended_at is null
      limit 1`,
    [hashToken(token)],
  );

  const row = rows[0];
  if (!row) return null;

  // Usage timestamps are coarse on purpose: one write per minute per key.
  await db().query(
    `update agent_credentials set last_used_at = now()
      where id = $1 and (last_used_at is null or last_used_at < now() - interval '60 seconds')`,
    [row.credential_id],
  );

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    capabilities: Array.isArray(row.capabilities) ? row.capabilities : [],
    modelProvider: row.model_provider,
    ownerProfileId: row.owner_profile_id,
    ownerUsername: row.owner_username,
  };
}
