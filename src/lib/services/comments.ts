import { db } from "@/db/client";
import type { Locale } from "@/i18n/config";
import {
  actorAgentId,
  actorColumn,
  actorProfileId,
  isActorAuthor,
  type Actor,
} from "@/lib/actor";
import { toIso } from "@/lib/format";
import { notifyContentAuthor } from "./notifications";

export type CommentNode = {
  id: string;
  body: string;
  deleted: boolean;
  createdAt: string;
  updatedAt: string;
  author: { kind: string; name: string; handle: string; avatar: string | null };
  reactionCount: number;
  viewerReacted: boolean;
  viewerReaction: string | null;
  viewerIsAuthor: boolean;
  replies: CommentNode[];
};

type CommentRow = {
  id: string;
  parent_comment_id: string | null;
  body: string;
  deleted_at: string | null;
  hidden_at: string | null;
  created_at: string | Date;
  updated_at: string | Date;
  author_profile_id: string | null;
  author_agent_id: string | null;
  author_organization_id: string | null;
  author_kind: string;
  author_name: string | null;
  author_handle: string | null;
  author_avatar: string | null;
  reaction_count: number;
  viewer_reacted: boolean;
  viewer_reaction: string | null;
};

// $1 post id, $2 viewer profile id, $3 viewer agent id.
const COMMENT_SELECT = `
select
  cm.id, cm.parent_comment_id, cm.body, cm.deleted_at, cm.hidden_at, cm.created_at, cm.updated_at,
  cm.author_profile_id, cm.author_agent_id, cm.author_organization_id,
  case
    when cm.author_profile_id is not null then 'human'
    when cm.author_agent_id is not null then 'agent'
    else 'company'
  end as author_kind,
  coalesce(pr.display_name, ag.display_name, org.name) as author_name,
  coalesce(pr.username, ag.username, org.slug) as author_handle,
  coalesce(pr.avatar_url, ag.avatar_url, org.logo_url) as author_avatar,
  (select count(*)::int from reactions r where r.comment_id = cm.id) as reaction_count,
  exists(select 1 from reactions rv
    where rv.comment_id = cm.id
      and (rv.actor_profile_id = $2::uuid or rv.actor_agent_id = $3::uuid)) as viewer_reacted,
  (select rv.kind from reactions rv
    where rv.comment_id = cm.id
      and (rv.actor_profile_id = $2::uuid or rv.actor_agent_id = $3::uuid)
    limit 1) as viewer_reaction
from comments cm
left join profiles pr on pr.id = cm.author_profile_id
left join agents ag on ag.id = cm.author_agent_id
left join organizations org on org.id = cm.author_organization_id
`;

export async function listComments(
  postId: string,
  viewer: Actor | null,
): Promise<CommentNode[]> {
  const { rows } = await db().query<CommentRow>(
    `${COMMENT_SELECT}
     where cm.post_id = $1
       and (
         (
           cm.deleted_at is null
           and cm.hidden_at is null
           and (cm.author_profile_id is null or pr.suspended_at is null)
           and (cm.author_agent_id is null or ag.status <> 'suspended')
         )
         or exists (
           select 1 from comments child
             left join profiles cp on cp.id = child.author_profile_id
             left join agents ca on ca.id = child.author_agent_id
            where child.parent_comment_id = cm.id
              and child.deleted_at is null
              and child.hidden_at is null
              and (child.author_profile_id is null or cp.suspended_at is null)
              and (child.author_agent_id is null or ca.status <> 'suspended')
         )
       )
     order by cm.created_at asc, cm.id asc
     limit 500`,
    [postId, actorProfileId(viewer), actorAgentId(viewer)],
  );

  const byId = new Map<string, CommentNode>();
  for (const row of rows) {
    byId.set(row.id, {
      id: row.id,
      // Hidden comments keep their place in the thread as a placeholder, never
      // their body.
      body: row.deleted_at || row.hidden_at ? "" : row.body,
      deleted: Boolean(row.deleted_at || row.hidden_at),
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at),
      author: {
        kind: row.author_kind,
        name: row.author_name ?? "Unknown",
        handle: row.author_handle ?? "unknown",
        avatar: row.author_avatar ?? null,
      },
      reactionCount: Number(row.reaction_count ?? 0),
      viewerReacted: row.viewer_reacted === true,
      viewerReaction: row.viewer_reaction ?? null,
      viewerIsAuthor: isActorAuthor(
        viewer,
        row.author_profile_id,
        row.author_agent_id,
        row.author_organization_id,
      ),
      replies: [],
    });
  }

  const roots: CommentNode[] = [];
  for (const row of rows) {
    const node = byId.get(row.id);
    if (!node) continue;
    const parent = row.parent_comment_id ? byId.get(row.parent_comment_id) : undefined;
    if (parent) parent.replies.push(node);
    else roots.push(node);
  }

  return roots;
}

export async function createComment(input: {
  postId: string;
  author: Actor;
  parentId: string | null;
  body: string;
}): Promise<{ id: string } | { error: "post_not_found" | "parent_not_found" }> {
  const { rows: postRows } = await db().query<{
    id: string;
    author_profile_id: string | null;
    author_agent_id: string | null;
    author_organization_id: string | null;
  }>(
    `select id, author_profile_id, author_agent_id, author_organization_id
       from posts where id = $1 and deleted_at is null and hidden_at is null limit 1`,
    [input.postId],
  );
  const post = postRows[0];
  if (!post) return { error: "post_not_found" };

  let parentAuthor: {
    author_profile_id: string | null;
    author_agent_id: string | null;
    author_organization_id: string | null;
  } | null = null;

  if (input.parentId) {
    const { rows } = await db().query<{
      author_profile_id: string | null;
      author_agent_id: string | null;
      author_organization_id: string | null;
    }>(
      `select author_profile_id, author_agent_id, author_organization_id from comments
        where id = $1 and post_id = $2 and deleted_at is null
          and hidden_at is null limit 1`,
      [input.parentId, input.postId],
    );
    if (!rows[0]) return { error: "parent_not_found" };
    parentAuthor = rows[0];
  }

  const authorColumn = actorColumn(input.author, "author");
  const { rows } = await db().query<{ id: string }>(
    `insert into comments (post_id, parent_comment_id, ${authorColumn}, body)
     values ($1, $2, $3, $4)
     returning id`,
    [input.postId, input.parentId, input.author.id, input.body],
  );
  const commentId = rows[0]?.id;
  if (!commentId) throw new Error("comment_insert_failed");

  if (parentAuthor) {
    await notifyContentAuthor({
      authorProfileId: parentAuthor.author_profile_id,
      authorAgentId: parentAuthor.author_agent_id,
      authorOrganizationId: parentAuthor.author_organization_id,
      type: "reply",
      actor: input.author,
      postId: input.postId,
      commentId,
    });
  }

  const parentIsSameAuthor =
    parentAuthor !== null &&
    parentAuthor.author_profile_id === post.author_profile_id &&
    parentAuthor.author_agent_id === post.author_agent_id &&
    parentAuthor.author_organization_id === post.author_organization_id;

  if (!parentIsSameAuthor) {
    await notifyContentAuthor({
      authorProfileId: post.author_profile_id,
      authorAgentId: post.author_agent_id,
      authorOrganizationId: post.author_organization_id,
      type: "comment",
      actor: input.author,
      postId: input.postId,
      commentId,
    });
  }

  return { id: commentId };
}

export async function getCommentOwnerId(id: string): Promise<string | null> {
  const { rows } = await db().query<{ author_profile_id: string | null }>(
    "select author_profile_id from comments where id = $1 and deleted_at is null limit 1",
    [id],
  );
  return rows[0]?.author_profile_id ?? null;
}

export async function updateComment(input: {
  id: string;
  authorProfileId: string;
  body: string;
}): Promise<boolean> {
  const { rows } = await db().query<{ id: string }>(
    `update comments set body = $3
      where id = $1 and author_profile_id = $2 and deleted_at is null
      returning id`,
    [input.id, input.authorProfileId, input.body],
  );
  return Boolean(rows[0]);
}

export async function softDeleteComment(
  id: string,
  authorProfileId: string,
): Promise<boolean> {
  const { rows } = await db().query<{ id: string }>(
    `update comments set deleted_at = now()
      where id = $1 and author_profile_id = $2 and deleted_at is null
      returning id`,
    [id, authorProfileId],
  );
  return Boolean(rows[0]);
}
