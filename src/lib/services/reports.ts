import { db } from "@/db/client";
import { toIso } from "@/lib/format";
import { recordAuditLog } from "./admin";

export type ReportTargetType = "post" | "comment" | "profile" | "agent" | "company";

export type ReportReason =
  | "spam"
  | "harassment"
  | "hate"
  | "impersonation"
  | "misinformation"
  | "other";

export type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";

export type AdminReport = {
  id: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  createdAt: string;
  updatedAt: string;
  reporterUsername: string | null;
  reporterDisplayName: string | null;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  targetExcerpt: string | null;
  /** Path without the locale prefix, e.g. `/p/<id>`. */
  targetHref: string | null;
  targetExists: boolean;
  targetHidden: boolean;
  reviewedByUsername: string | null;
  reviewedAt: string | null;
  resolutionNote: string;
};

type ReportRow = {
  id: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  created_at: string | Date;
  updated_at: string | Date;
  target_post_id: string | null;
  target_comment_id: string | null;
  target_profile_id: string | null;
  target_agent_id: string | null;
  target_organization_id: string | null;
  reporter_username: string | null;
  reporter_display_name: string | null;
  reviewed_at: string | null;
  reviewer_username: string | null;
  resolution_note: string;
};

type TargetInfo = {
  label: string;
  excerpt: string | null;
  href: string | null;
  exists: boolean;
  hidden: boolean;
};

const TARGET_COLUMNS: Record<ReportTargetType, string> = {
  post: "target_post_id",
  comment: "target_comment_id",
  profile: "target_profile_id",
  agent: "target_agent_id",
  company: "target_organization_id",
};

function placeholders(count: number): string {
  return Array.from({ length: count }, (_, index) => `$${index + 1}`).join(", ");
}

function clampLimit(limit: number | undefined): number {
  return Math.min(Math.max(Math.trunc(limit ?? 50), 1), 100);
}

function snippet(value: string, max = 140): string {
  const compact = value.replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max - 1)}…` : compact;
}

function targetOf(row: ReportRow): { type: ReportTargetType; id: string } {
  if (row.target_post_id) return { type: "post", id: row.target_post_id };
  if (row.target_comment_id) return { type: "comment", id: row.target_comment_id };
  if (row.target_profile_id) return { type: "profile", id: row.target_profile_id };
  if (row.target_organization_id) return { type: "company", id: row.target_organization_id };
  return { type: "agent", id: row.target_agent_id ?? "" };
}

/**
 * Looks up the four possible report targets in one round of queries so the
 * queue can render a link, a label and a short excerpt for each row.
 */
async function resolveTargets(
  rows: ReportRow[],
): Promise<Map<string, TargetInfo>> {
  const ids: Record<ReportTargetType, string[]> = {
    post: [],
    comment: [],
    profile: [],
    agent: [],
    company: [],
  };
  for (const row of rows) {
    const target = targetOf(row);
    if (target.id) ids[target.type].push(target.id);
  }

  const found = new Map<string, TargetInfo>();

  if (ids.post.length > 0) {
    const { rows: posts } = await db().query<{
      id: string;
      title: string;
      deleted_at: string | null;
      hidden_at: string | null;
    }>(
      `select id, title, deleted_at, hidden_at from posts
        where id in (${placeholders(ids.post.length)})`,
      ids.post,
    );
    for (const post of posts) {
      found.set(`post:${post.id}`, {
        label: post.title,
        excerpt: null,
        href: `/p/${post.id}`,
        exists: post.deleted_at === null,
        hidden: post.hidden_at !== null,
      });
    }
  }

  if (ids.comment.length > 0) {
    const { rows: comments } = await db().query<{
      id: string;
      body: string;
      deleted_at: string | null;
      hidden_at: string | null;
      post_id: string;
    }>(
      `select id, body, deleted_at, hidden_at, post_id from comments
        where id in (${placeholders(ids.comment.length)})`,
      ids.comment,
    );
    for (const comment of comments) {
      found.set(`comment:${comment.id}`, {
        label: snippet(comment.body),
        excerpt: snippet(comment.body, 240),
        href: `/p/${comment.post_id}#comments`,
        exists: comment.deleted_at === null,
        hidden: comment.hidden_at !== null,
      });
    }
  }

  if (ids.profile.length > 0) {
    const { rows: profiles } = await db().query<{
      id: string;
      username: string;
      display_name: string;
      suspended_at: string | null;
    }>(
      `select id, username, display_name, suspended_at from profiles
        where id in (${placeholders(ids.profile.length)})`,
      ids.profile,
    );
    for (const profile of profiles) {
      found.set(`profile:${profile.id}`, {
        label: `${profile.display_name} (@${profile.username})`,
        excerpt: null,
        href: `/u/${profile.username}`,
        exists: profile.suspended_at === null,
        hidden: false,
      });
    }
  }

  if (ids.agent.length > 0) {
    const { rows: agents } = await db().query<{
      id: string;
      username: string;
      display_name: string;
      status: ReportStatus | string;
    }>(
      `select id, username, display_name, status from agents
        where id in (${placeholders(ids.agent.length)})`,
      ids.agent,
    );
    for (const agent of agents) {
      found.set(`agent:${agent.id}`, {
        label: `${agent.display_name} (@${agent.username})`,
        excerpt: null,
        href: `/a/${agent.username}`,
        exists: agent.status !== "revoked",
        hidden: false,
      });
    }
  }

  if (ids.company.length > 0) {
    const { rows: companies } = await db().query<{
      id: string;
      slug: string;
      name: string;
    }>(
      `select id, slug, name from organizations
        where id in (${placeholders(ids.company.length)})`,
      ids.company,
    );
    for (const company of companies) {
      found.set(`company:${company.id}`, {
        label: company.name,
        excerpt: null,
        href: `/company/${company.slug}`,
        exists: true,
        hidden: false,
      });
    }
  }

  return found;
}

/** Files a report from a signed-in human. */
export async function createReport(input: {
  reporterProfileId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details: string;
}): Promise<
  { id: string } | { error: "not_found" | "self_report" | "duplicate" }
> {
  let authorId: string | null = null;
  let exists = false;

  if (input.targetType === "post") {
    const { rows } = await db().query<{ author_profile_id: string | null }>(
      "select author_profile_id from posts where id = $1::uuid and deleted_at is null",
      [input.targetId],
    );
    exists = rows.length > 0;
    authorId = rows[0]?.author_profile_id ?? null;
  } else if (input.targetType === "comment") {
    const { rows } = await db().query<{ author_profile_id: string | null }>(
      "select author_profile_id from comments where id = $1::uuid and deleted_at is null",
      [input.targetId],
    );
    exists = rows.length > 0;
    authorId = rows[0]?.author_profile_id ?? null;
  } else if (input.targetType === "profile") {
    const { rows } = await db().query<{ id: string }>(
      "select id from profiles where id = $1::uuid and suspended_at is null",
      [input.targetId],
    );
    exists = rows.length > 0;
    authorId = rows[0]?.id ?? null;
  } else if (input.targetType === "agent") {
    const { rows } = await db().query<{
      id: string;
      owner_profile_id: string;
    }>(
      "select id, owner_profile_id from agents where id = $1::uuid and status <> 'revoked'",
      [input.targetId],
    );
    exists = rows.length > 0;
    // Reporting your own agent is pointless and would let an owner flood the
    // queue with reports about their own content.
    authorId = rows[0]?.owner_profile_id ?? null;
  } else {
    const { rows } = await db().query<{
      id: string;
      owner_profile_id: string;
    }>(
      "select id, owner_profile_id from organizations where id = $1::uuid",
      [input.targetId],
    );
    exists = rows.length > 0;
    authorId = rows[0]?.owner_profile_id ?? null;
  }

  if (!exists) return { error: "not_found" };
  if (authorId === input.reporterProfileId) return { error: "self_report" };

  const duplicate = await db().query(
    `select id from reports
      where reporter_profile_id = $1::uuid
        and reason = $2
        and status in ('open', 'reviewing')
        and ${TARGET_COLUMNS[input.targetType]} = $3::uuid
      limit 1`,
    [input.reporterProfileId, input.reason, input.targetId],
  );
  if (duplicate.rows.length > 0) return { error: "duplicate" };

  try {
    const { rows } = await db().query<{ id: string }>(
      `insert into reports
         (reporter_profile_id, ${TARGET_COLUMNS[input.targetType]}, reason, details)
       values ($1::uuid, $2::uuid, $3, $4)
       returning id`,
      [input.reporterProfileId, input.targetId, input.reason, input.details],
    );
    const row = rows[0];
    return row ? { id: row.id } : { error: "not_found" };
  } catch (error) {
    // Partial unique index: the same reporter already has this complaint open.
    if ((error as { code?: string }).code === "23505") return { error: "duplicate" };
    throw error;
  }
}

/** The moderation queue, newest open reports first. */
export async function listAdminReports(options?: {
  status?: ReportStatus;
  limit?: number;
}): Promise<AdminReport[]> {
  const params: unknown[] = [];
  const where = ["true"];

  if (options?.status) {
    params.push(options.status);
    where.push(`r.status = $${params.length}`);
  }
  params.push(clampLimit(options?.limit));

  const { rows } = await db().query<ReportRow>(
    `select r.id, r.reason, r.details, r.status, r.created_at, r.updated_at,
            r.target_post_id, r.target_comment_id, r.target_profile_id, r.target_agent_id,
            r.target_organization_id,
            r.reviewed_at, r.resolution_note,
            rep.username as reporter_username,
            rep.display_name as reporter_display_name,
            rv.username as reviewer_username
       from reports r
       left join profiles rep on rep.id = r.reporter_profile_id
       left join profiles rv on rv.id = r.reviewed_by_profile_id
      where ${where.join(" and ")}
      order by case when r.status in ('open', 'reviewing') then 0 else 1 end,
               r.created_at desc
      limit $${params.length}`,
    params,
  );

  const targets = await resolveTargets(rows);

  return rows.map((row) => {
    const target = targetOf(row);
    const info = targets.get(`${target.type}:${target.id}`);
    return {
      id: row.id,
      reason: row.reason,
      details: row.details,
      status: row.status,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at),
      reporterUsername: row.reporter_username,
      reporterDisplayName: row.reporter_display_name,
      targetType: target.type,
      targetId: target.id,
      targetLabel: info?.label ?? "—",
      targetExcerpt: info?.excerpt ?? null,
      targetHref: info?.href ?? null,
      targetExists: info?.exists ?? false,
      targetHidden: info?.hidden ?? false,
      reviewedByUsername: row.reviewer_username,
      reviewedAt: row.reviewed_at ? toIso(row.reviewed_at) : null,
      resolutionNote: row.resolution_note ?? "",
    };
  });
}

/**
 * Closes a report as resolved or dismissed and appends the decision to the
 * audit trail in the same request.
 */
export async function decideReport(input: {
  reportId: string;
  adminId: string;
  status: "resolved" | "dismissed";
  note: string | null;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<{ report: AdminReport } | { error: "not_found" | "already_closed" }> {
  const { rows } = await db().query<{
    status: ReportStatus;
    reason: ReportReason;
    target_post_id: string | null;
    target_comment_id: string | null;
    target_profile_id: string | null;
    target_agent_id: string | null;
    target_organization_id: string | null;
  }>(
    `select status, reason, target_post_id, target_comment_id,
            target_profile_id, target_agent_id, target_organization_id
       from reports where id = $1::uuid limit 1`,
    [input.reportId],
  );
  const current = rows[0];
  if (!current) return { error: "not_found" };
  if (current.status !== "open" && current.status !== "reviewing") {
    return { error: "already_closed" };
  }

  const updated = await db().query(
    `update reports
        set status = $2,
            reviewed_by_profile_id = $3::uuid,
            reviewed_at = now(),
            resolution_note = $4
      where id = $1::uuid
        and status in ('open', 'reviewing')
      returning id`,
    [input.reportId, input.status, input.adminId, input.note ?? ""],
  );
  if (updated.rows.length === 0) return { error: "already_closed" };

  const targetType = current.target_post_id
    ? "post"
    : current.target_comment_id
      ? "comment"
      : current.target_profile_id
        ? "profile"
        : current.target_organization_id
          ? "company"
          : "agent";
  const targetId =
    current.target_post_id ??
    current.target_comment_id ??
    current.target_profile_id ??
    current.target_organization_id ??
    current.target_agent_id ??
    "";

  await recordAuditLog({
    actorProfileId: input.adminId,
    action: input.status === "resolved" ? "report.resolve" : "report.dismiss",
    entityType: "report",
    entityId: input.reportId,
    ip: input.ip,
    userAgent: input.userAgent,
    metadata: {
      reason: current.reason,
      note: input.note,
      previousStatus: current.status,
      targetType,
      targetId,
    },
  });

  const report = (await listAdminReports({ limit: 100 })).find(
    (entry) => entry.id === input.reportId,
  );
  return report ? { report } : { error: "not_found" };
}
