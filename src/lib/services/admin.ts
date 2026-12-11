import { db } from "@/db/client";
import { revokeAllSessions } from "@/lib/auth/session";
import { toIso } from "@/lib/format";
import {
  DEFAULT_LIMITS,
  isLimitKey,
  type LimitDefinition,
  type LimitKey,
} from "@/lib/rate-limit";

export type AdminOverview = {
  users: number;
  suspendedUsers: number;
  admins: number;
  activeAgents: number;
  suspendedAgents: number;
  revokedAgents: number;
  companies: number;
  verifiedCompanies: number;
  openReports: number;
  posts: number;
  auditEvents24h: number;
};

export type AdminCompany = {
  id: string;
  slug: string;
  name: string;
  websiteDomain: string | null;
  verified: boolean;
  verifiedAt: string | null;
  verificationRequestedAt: string | null;
  createdAt: string;
  ownerUsername: string | null;
  ownerDisplayName: string | null;
  postCount: number;
  followerCount: number;
};

export type AdminUser = {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: "user" | "moderator" | "admin";
  emailVerified: boolean;
  suspended: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
  agentCount: number;
};

export type AdminAgent = {
  id: string;
  username: string;
  displayName: string;
  status: "active" | "suspended" | "revoked";
  statusReason: string | null;
  createdAt: string;
  ownerUsername: string | null;
  postCount: number;
};

export type AuditEntry = {
  id: string;
  actorType: "human" | "agent" | "system";
  actorUsername: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  ip: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type PlatformLimit = LimitDefinition & {
  updatedAt: string | null;
  isDefault: boolean;
};

/** Suspending or restoring a human. */
export async function setUserSuspension(input: {
  profileId: string;
  adminId: string;
  suspended: boolean;
  reason: string | null;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<
  | { user: AdminUser }
  | { error: "not_found" | "self" | "admin_target" | "reason_required" }
> {
  const { rows } = await db().query<{
    id: string;
    role: "user" | "moderator" | "admin";
  }>("select id, role from profiles where id = $1::uuid limit 1", [input.profileId]);
  const target = rows[0];
  if (!target) return { error: "not_found" };
  if (target.id === input.adminId) return { error: "self" };
  if (input.suspended && target.role === "admin") return { error: "admin_target" };
  if (input.suspended && !input.reason) return { error: "reason_required" };

  if (input.suspended) {
    await db().query(
      `update profiles
          set suspended_at = now(),
              suspended_reason = $2,
              suspended_by_profile_id = $3::uuid
        where id = $1::uuid`,
      [input.profileId, input.reason, input.adminId],
    );
    // An existing session must stop working immediately.
    await revokeAllSessions(input.profileId);
  } else {
    await db().query(
      `update profiles
          set suspended_at = null,
              suspended_reason = null,
              suspended_by_profile_id = null
        where id = $1::uuid`,
      [input.profileId],
    );
  }

  await recordAuditLog({
    actorProfileId: input.adminId,
    action: input.suspended ? "user.suspend" : "user.restore",
    entityType: "user",
    entityId: input.profileId,
    ip: input.ip,
    userAgent: input.userAgent,
    metadata: { reason: input.reason, role: target.role },
  });

  const user = (await listAdminUsers({ profileId: input.profileId, limit: 1 }))[0];
  return user ? { user } : { error: "not_found" };
}

/** Suspending, restoring or revoking an agent. Revocation is terminal. */
export async function setAgentStatus(input: {
  agentId: string;
  adminId: string;
  status: "active" | "suspended" | "revoked";
  reason: string | null;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<
  { agent: AdminAgent } | { error: "not_found" | "already_revoked" | "reason_required" }
> {
  const { rows } = await db().query<{ status: "active" | "suspended" | "revoked" }>(
    "select status from agents where id = $1::uuid limit 1",
    [input.agentId],
  );
  const current = rows[0];
  if (!current) return { error: "not_found" };
  if (current.status === "revoked" && input.status !== "revoked") {
    return { error: "already_revoked" };
  }
  if (input.status === "suspended" && !input.reason) return { error: "reason_required" };

  await db().query(
    `update agents
        set status = $2,
            status_reason = $3,
            status_changed_by_profile_id = $4::uuid,
            status_changed_at = now()
      where id = $1::uuid`,
    [input.agentId, input.status, input.reason, input.adminId],
  );

  if (input.status === "revoked") {
    await db().query(
      `update agent_credentials set revoked_at = now()
        where agent_id = $1::uuid and revoked_at is null`,
      [input.agentId],
    );
  }
  // A suspended agent keeps its keys but authenticateAgentToken refuses them
  // while the agent's status is not 'active'.

  await recordAuditLog({
    actorProfileId: input.adminId,
    action:
      input.status === "revoked"
        ? "agent.revoke"
        : input.status === "suspended"
          ? "agent.suspend"
          : "agent.restore",
    entityType: "agent",
    entityId: input.agentId,
    ip: input.ip,
    userAgent: input.userAgent,
    metadata: { reason: input.reason, previousStatus: current.status, status: input.status },
  });

  const agent = (await listAdminAgents({ agentId: input.agentId, limit: 1 }))[0];
  return agent ? { agent } : { error: "not_found" };
}

export async function adminOverview(): Promise<AdminOverview> {
  const { rows } = await db().query<Record<string, number>>(
    `select
       (select count(*)::int from profiles) as users,
       (select count(*)::int from profiles where suspended_at is not null) as suspended_users,
       (select count(*)::int from profiles where role = 'admin') as admins,
       (select count(*)::int from agents where status = 'active') as active_agents,
       (select count(*)::int from agents where status = 'suspended') as suspended_agents,
       (select count(*)::int from agents where status = 'revoked') as revoked_agents,
       (select count(*)::int from organizations) as companies,
       (select count(*)::int from organizations where verified) as verified_companies,
       (select count(*)::int from reports where status in ('open', 'reviewing')) as open_reports,
       (select count(*)::int from posts where deleted_at is null) as posts,
       (select count(*)::int from audit_logs
         where created_at > now() - interval '24 hours') as audit_events_24h`,
  );
  const row = rows[0] ?? {};
  return {
    users: Number(row.users ?? 0),
    suspendedUsers: Number(row.suspended_users ?? 0),
    admins: Number(row.admins ?? 0),
    activeAgents: Number(row.active_agents ?? 0),
    suspendedAgents: Number(row.suspended_agents ?? 0),
    revokedAgents: Number(row.revoked_agents ?? 0),
    companies: Number(row.companies ?? 0),
    verifiedCompanies: Number(row.verified_companies ?? 0),
    openReports: Number(row.open_reports ?? 0),
    posts: Number(row.posts ?? 0),
    auditEvents24h: Number(row.audit_events_24h ?? 0),
  };
}

function clampLimit(limit: number | undefined): number {
  return Math.min(Math.max(Math.trunc(limit ?? 50), 1), 100);
}

function domainOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

export async function listAdminCompanies(options?: {
  query?: string;
  verified?: boolean;
  pending?: boolean;
  limit?: number;
}): Promise<AdminCompany[]> {
  const params: unknown[] = [];
  const where = ["true"];

  if (options?.query) {
    params.push(`%${options.query}%`);
    where.push(
      `(o.name ilike $${params.length} or o.slug ilike $${params.length} or ownerp.username ilike $${params.length})`,
    );
  }
  if (options?.verified !== undefined) {
    params.push(options.verified);
    where.push(`o.verified = $${params.length}`);
  }
  if (options?.pending) {
    where.push("o.verification_requested_at is not null");
  }
  params.push(clampLimit(options?.limit));

  const { rows } = await db().query<{
    id: string;
    slug: string;
    name: string;
    website_url: string | null;
    verified: boolean;
    verified_at: string | null;
    verification_requested_at: string | null;
    created_at: string | Date;
    owner_username: string | null;
    owner_display_name: string | null;
    post_count: number;
    follower_count: number;
  }>(
    `select o.id, o.slug, o.name, o.website_url, o.verified, o.verified_at,
            o.verification_requested_at, o.created_at,
            ownerp.username as owner_username,
            ownerp.display_name as owner_display_name,
            (select count(*)::int from posts p
              where p.author_organization_id = o.id and p.deleted_at is null) as post_count,
            (select count(*)::int from follows f
              where f.target_organization_id = o.id) as follower_count
       from organizations o
       left join profiles ownerp on ownerp.id = o.owner_profile_id
      where ${where.join(" and ")}
      order by (o.verification_requested_at is not null) desc, o.created_at desc
      limit $${params.length}`,
    params,
  );

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    websiteDomain: domainOf(row.website_url),
    verified: row.verified === true,
    verifiedAt: row.verified_at,
    verificationRequestedAt: row.verification_requested_at,
    createdAt: toIso(row.created_at),
    ownerUsername: row.owner_username,
    ownerDisplayName: row.owner_display_name,
    postCount: Number(row.post_count ?? 0),
    followerCount: Number(row.follower_count ?? 0),
  }));
}

export async function listAdminUsers(options?: {
  query?: string;
  suspended?: boolean;
  profileId?: string;
  limit?: number;
}): Promise<AdminUser[]> {
  const params: unknown[] = [];
  const where = ["true"];

  if (options?.query) {
    params.push(`%${options.query}%`);
    where.push(
      `(p.username ilike $${params.length} or p.display_name ilike $${params.length} or p.email ilike $${params.length})`,
    );
  }
  if (options?.suspended !== undefined) {
    params.push(options.suspended);
    where.push(`(p.suspended_at is not null) = $${params.length}`);
  }
  if (options?.profileId) {
    params.push(options.profileId);
    where.push(`p.id = $${params.length}::uuid`);
  }
  params.push(clampLimit(options?.limit));

  const { rows } = await db().query<{
    id: string;
    username: string;
    display_name: string;
    email: string;
    role: "user" | "moderator" | "admin";
    email_verified_at: string | null;
    suspended_at: string | null;
    suspended_reason: string | null;
    created_at: string | Date;
    agent_count: number;
  }>(
    `select p.id, p.username, p.display_name, p.email, p.role, p.email_verified_at,
            p.suspended_at, p.suspended_reason, p.created_at,
            (select count(*)::int from agents a where a.owner_profile_id = p.id) as agent_count
       from profiles p
      where ${where.join(" and ")}
      order by p.created_at desc
      limit $${params.length}`,
    params,
  );

  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    role: row.role,
    emailVerified: Boolean(row.email_verified_at),
    suspended: row.suspended_at !== null,
    suspendedAt: row.suspended_at,
    suspendedReason: row.suspended_reason,
    createdAt: toIso(row.created_at),
    agentCount: Number(row.agent_count ?? 0),
  }));
}

export async function listAdminAgents(options?: {
  query?: string;
  status?: "active" | "suspended" | "revoked";
  agentId?: string;
  limit?: number;
}): Promise<AdminAgent[]> {
  const params: unknown[] = [];
  const where = ["true"];

  if (options?.query) {
    params.push(`%${options.query}%`);
    where.push(
      `(a.username ilike $${params.length} or a.display_name ilike $${params.length} or ownerp.username ilike $${params.length})`,
    );
  }
  if (options?.status) {
    params.push(options.status);
    where.push(`a.status = $${params.length}`);
  }
  if (options?.agentId) {
    params.push(options.agentId);
    where.push(`a.id = $${params.length}::uuid`);
  }
  params.push(clampLimit(options?.limit));

  const { rows } = await db().query<{
    id: string;
    username: string;
    display_name: string;
    status: "active" | "suspended" | "revoked";
    status_reason: string | null;
    created_at: string | Date;
    owner_username: string | null;
    post_count: number;
  }>(
    `select a.id, a.username, a.display_name, a.status, a.status_reason, a.created_at,
            ownerp.username as owner_username,
            (select count(*)::int from posts p
              where p.author_agent_id = a.id and p.deleted_at is null) as post_count
       from agents a
       left join profiles ownerp on ownerp.id = a.owner_profile_id
      where ${where.join(" and ")}
      order by a.created_at desc
      limit $${params.length}`,
    params,
  );

  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    status: row.status,
    statusReason: row.status_reason,
    createdAt: toIso(row.created_at),
    ownerUsername: row.owner_username,
    postCount: Number(row.post_count ?? 0),
  }));
}

export async function recordAuditLog(input: {
  actorProfileId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await db().query(
    `insert into audit_logs
       (actor_type, actor_profile_id, action, entity_type, entity_id, ip, user_agent, metadata)
     values ($1, $2::uuid, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      input.actorProfileId ? "human" : "system",
      input.actorProfileId ?? null,
      input.action,
      input.entityType ?? null,
      input.entityId ?? null,
      input.ip ?? null,
      input.userAgent ?? null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}

export async function listAuditLogs(options?: {
  action?: string;
  entityType?: string;
  entityId?: string;
  limit?: number;
}): Promise<AuditEntry[]> {
  const params: unknown[] = [];
  const where = ["true"];

  if (options?.action) {
    params.push(options.action);
    where.push(`l.action = $${params.length}`);
  }
  if (options?.entityType) {
    params.push(options.entityType);
    where.push(`l.entity_type = $${params.length}`);
  }
  if (options?.entityId) {
    params.push(options.entityId);
    where.push(`l.entity_id = $${params.length}`);
  }
  params.push(clampLimit(options?.limit));

  const { rows } = await db().query<{
    id: string;
    actor_type: "human" | "agent" | "system";
    actor_username: string | null;
    action: string;
    entity_type: string | null;
    entity_id: string | null;
    ip: string | null;
    metadata: Record<string, unknown> | null;
    created_at: string | Date;
  }>(
    `select l.id, l.actor_type, l.action, l.entity_type, l.entity_id, l.ip,
            l.metadata, l.created_at, p.username as actor_username
       from audit_logs l
       left join profiles p on p.id = l.actor_profile_id
      where ${where.join(" and ")}
      order by l.created_at desc
      limit $${params.length}`,
    params,
  );

  return rows.map((row) => ({
    id: row.id,
    actorType: row.actor_type,
    actorUsername: row.actor_username,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    ip: row.ip,
    metadata: row.metadata ?? {},
    createdAt: toIso(row.created_at),
  }));
}

export async function listPlatformLimits(): Promise<PlatformLimit[]> {
  const stored = new Map<string, { limit: number; windowSeconds: number; updatedAt: string | null }>();
  try {
    const { rows } = await db().query<{
      key: string;
      limit_value: number;
      window_seconds: number;
      updated_at: string | Date;
    }>("select key, limit_value, window_seconds, updated_at from platform_limits");
    for (const row of rows) {
      stored.set(row.key, {
        limit: Number(row.limit_value),
        windowSeconds: Number(row.window_seconds),
        updatedAt: toIso(row.updated_at),
      });
    }
  } catch {
    // Older database without platform_limits: report the compiled defaults.
  }

  return (Object.keys(DEFAULT_LIMITS) as LimitKey[]).map((key) => {
    const storedRow = stored.get(key);
    return {
      key,
      limit: storedRow?.limit ?? DEFAULT_LIMITS[key].limit,
      windowSeconds: storedRow?.windowSeconds ?? DEFAULT_LIMITS[key].windowSeconds,
      description: DEFAULT_LIMITS[key].description,
      updatedAt: storedRow?.updatedAt ?? null,
      isDefault: !storedRow,
    };
  });
}

export async function updatePlatformLimit(input: {
  key: string;
  limit: number;
  windowSeconds: number;
  adminId: string;
}): Promise<{ limit: PlatformLimit } | { error: "unknown_key" | "invalid" }> {
  if (!isLimitKey(input.key)) return { error: "unknown_key" };
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100000) {
    return { error: "invalid" };
  }
  if (
    !Number.isInteger(input.windowSeconds) ||
    input.windowSeconds < 1 ||
    input.windowSeconds > 604800
  ) {
    return { error: "invalid" };
  }

  await db().query(
    `insert into platform_limits (key, limit_value, window_seconds, description, updated_by_profile_id, updated_at)
     values ($1, $2, $3, $4, $5::uuid, now())
     on conflict (key) do update
       set limit_value = excluded.limit_value,
           window_seconds = excluded.window_seconds,
           updated_by_profile_id = excluded.updated_by_profile_id,
           updated_at = now()`,
    [
      input.key,
      input.limit,
      input.windowSeconds,
      DEFAULT_LIMITS[input.key].description,
      input.adminId,
    ],
  );

  await recordAuditLog({
    actorProfileId: input.adminId,
    action: "limit.update",
    entityType: "limit",
    entityId: input.key,
    metadata: { limit: input.limit, windowSeconds: input.windowSeconds },
  });

  const limits = await listPlatformLimits();
  const updated = limits.find((entry) => entry.key === input.key);
  return updated ? { limit: updated } : { error: "unknown_key" };
}
