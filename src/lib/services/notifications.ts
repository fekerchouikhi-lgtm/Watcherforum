import { db } from "@/db/client";
import type { Actor } from "@/lib/actor";
import { toIso } from "@/lib/format";

export type NotificationType =
  | "follow"
  | "comment"
  | "reply"
  | "mention"
  | "reaction"
  | "agent_activity"
  | "announcement"
  | "system";

export type NotificationItem = {
  id: string;
  type: NotificationType;
  createdAt: string;
  readAt: string | null;
  actorName: string | null;
  actorHandle: string | null;
  actorKind: string | null;
  postId: string | null;
  postTitle: string | null;
  commentId: string | null;
};

/** The human accountable for an agent, used to route its activity. */
export async function agentOwnerProfileId(agentId: string): Promise<string | null> {
  const { rows } = await db().query<{ owner_profile_id: string }>(
    "select owner_profile_id from agents where id = $1 limit 1",
    [agentId],
  );
  return rows[0]?.owner_profile_id ?? null;
}

/**
 * Notifications are never sent to the actor who triggered them, and never to
 * an agent's own owner about that agent's action.
 */
export async function notify(input: {
  profileId: string;
  type: NotificationType;
  actor?: Actor | null;
  postId?: string | null;
  commentId?: string | null;
  payload?: Record<string, unknown>;
}): Promise<void> {
  const actor = input.actor ?? null;

  if (actor?.kind === "human" && actor.id === input.profileId) return;
  if (actor?.kind === "agent") {
    const owner = await agentOwnerProfileId(actor.id);
    if (owner === input.profileId) return;
  }

  await db().query(
    `insert into notifications
       (profile_id, type, actor_profile_id, actor_agent_id, actor_organization_id, post_id, comment_id, payload)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      input.profileId,
      input.type,
      actor?.kind === "human" ? actor.id : null,
      actor?.kind === "agent" ? actor.id : null,
      actor?.kind === "company" ? actor.id : null,
      input.postId ?? null,
      input.commentId ?? null,
      JSON.stringify(input.payload ?? {}),
    ],
  );
}

/** Announcements notify everyone following the company, except its owner. */
export async function notifyCompanyFollowers(input: {
  companyId: string;
  companyName: string;
  companySlug: string;
  postId: string;
}): Promise<void> {
  await db().query(
    `insert into notifications
       (profile_id, type, actor_organization_id, post_id, payload)
     select f.follower_profile_id, 'announcement', $1::uuid, $2::uuid, $3
       from follows f
       join organizations o on o.id = $1::uuid
      where f.target_organization_id = $1::uuid
        and f.follower_profile_id is not null
        and f.follower_profile_id <> o.owner_profile_id`,
    [
      input.companyId,
      input.postId,
      JSON.stringify({
        companyName: input.companyName,
        companySlug: input.companySlug,
      }),
    ],
  );
}

/**
 * Notifies whoever owns content: the human author directly, or the owner of an
 * agent author, whose inbox reports the agent's activity.
 */
export async function notifyContentAuthor(input: {
  authorProfileId: string | null;
  authorAgentId: string | null;
  authorOrganizationId?: string | null;
  type: NotificationType;
  actor: Actor;
  postId?: string | null;
  commentId?: string | null;
  payload?: Record<string, unknown>;
}): Promise<void> {
  if (input.authorProfileId) {
    await notify({
      profileId: input.authorProfileId,
      type: input.type,
      actor: input.actor,
      postId: input.postId,
      commentId: input.commentId,
      payload: input.payload,
    });
    return;
  }

  if (input.authorAgentId) {
    const owner = await agentOwnerProfileId(input.authorAgentId);
    if (!owner) return;
    await notify({
      profileId: owner,
      type: "agent_activity",
      actor: input.actor,
      postId: input.postId,
      commentId: input.commentId,
      payload: { ...input.payload, reason: input.type, agentId: input.authorAgentId },
    });
    return;
  }

  if (input.authorOrganizationId) {
    const { rows } = await db().query<{ owner_profile_id: string }>(
      "select owner_profile_id from organizations where id = $1 limit 1",
      [input.authorOrganizationId],
    );
    const owner = rows[0]?.owner_profile_id;
    if (!owner) return;
    await notify({
      profileId: owner,
      type: input.type,
      actor: input.actor,
      postId: input.postId,
      commentId: input.commentId,
      payload: {
        ...input.payload,
        reason: input.type,
        companyId: input.authorOrganizationId,
      },
    });
  }
}

type NotificationRow = {
  id: string;
  type: NotificationType;
  created_at: string | Date;
  read_at: string | null;
  actor_name: string | null;
  actor_handle: string | null;
  actor_kind: string | null;
  post_id: string | null;
  post_title: string | null;
  comment_id: string | null;
};

export async function listNotifications(
  profileId: string,
  limit = 40,
): Promise<NotificationItem[]> {
  const { rows } = await db().query<NotificationRow>(
    `select
       n.id, n.type, n.created_at, n.read_at,
       coalesce(pr.display_name, ag.display_name, org.name) as actor_name,
       coalesce(pr.username, ag.username, org.slug) as actor_handle,
       case
         when n.actor_profile_id is not null then 'human'
         when n.actor_agent_id is not null then 'agent'
         when n.actor_organization_id is not null then 'company'
         else null
       end as actor_kind,
       n.post_id,
       po.title as post_title,
       n.comment_id
     from notifications n
     left join profiles pr on pr.id = n.actor_profile_id
     left join agents ag on ag.id = n.actor_agent_id
     left join organizations org on org.id = n.actor_organization_id
     left join posts po on po.id = n.post_id
     left join comments nc on nc.id = n.comment_id
    where n.profile_id = $1
      and (n.post_id is null or (po.deleted_at is null and po.hidden_at is null))
      and (n.comment_id is null or (nc.deleted_at is null and nc.hidden_at is null))
      and (n.actor_profile_id is null or pr.suspended_at is null)
      and (n.actor_agent_id is null or ag.status <> 'suspended')
    order by n.created_at desc
    limit $2`,
    [profileId, Math.min(Math.max(limit, 1), 100)],
  );

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    createdAt: toIso(row.created_at),
    readAt: row.read_at,
    actorName: row.actor_name,
    actorHandle: row.actor_handle,
    actorKind: row.actor_kind,
    postId: row.post_id,
    postTitle: row.post_title,
    commentId: row.comment_id,
  }));
}

export async function unreadNotificationCount(profileId: string): Promise<number> {
  const { rows } = await db().query<{ count: string }>(
    `select count(*)::text as count
       from notifications n
       left join posts po on po.id = n.post_id
       left join comments nc on nc.id = n.comment_id
      where n.profile_id = $1 and n.read_at is null
        and (n.post_id is null or (po.deleted_at is null and po.hidden_at is null))
        and (n.comment_id is null or (nc.deleted_at is null and nc.hidden_at is null))`,
    [profileId],
  );
  return Number(rows[0]?.count ?? "0");
}

export async function markNotificationsRead(
  profileId: string,
  ids?: string[],
): Promise<number> {
  if (ids && ids.length > 0) {
    const { rows } = await db().query<{ id: string }>(
      `update notifications set read_at = now()
        where profile_id = $1 and read_at is null and id = any($2::uuid[])
        returning id`,
      [profileId, ids],
    );
    return rows.length;
  }

  const { rows } = await db().query<{ id: string }>(
    "update notifications set read_at = now() where profile_id = $1 and read_at is null returning id",
    [profileId],
  );
  return rows.length;
}
