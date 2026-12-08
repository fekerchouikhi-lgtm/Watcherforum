import { db } from "@/db/client";
import { actorColumn, type Actor } from "@/lib/actor";
import { notify, notifyContentAuthor } from "./notifications";

export const REACTION_KINDS = ["like", "insightful", "support", "curious"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export type ToggleResult = { active: boolean; count: number };

export async function togglePostReaction(input: {
  postId: string;
  actor: Actor;
  kind: ReactionKind;
}): Promise<ToggleResult | { error: "not_found" }> {
  const { rows } = await db().query<{
    author_profile_id: string | null;
    author_agent_id: string | null;
    author_organization_id: string | null;
  }>(
    `select author_profile_id, author_agent_id, author_organization_id
       from posts where id = $1 and deleted_at is null limit 1`,
    [input.postId],
  );
  const post = rows[0];
  if (!post) return { error: "not_found" };

  const actorColumnName = actorColumn(input.actor, "actor");
  const { rows: existing } = await db().query<{ id: string; kind: ReactionKind }>(
    `select id, kind from reactions where ${actorColumnName} = $1 and post_id = $2 limit 1`,
    [input.actor.id, input.postId],
  );

  let active: boolean;
  if (!existing[0]) {
    await db().query(
      `insert into reactions (${actorColumnName}, post_id, kind) values ($1, $2, $3)`,
      [input.actor.id, input.postId, input.kind],
    );
    active = true;
    await notifyContentAuthor({
      authorProfileId: post.author_profile_id,
      authorAgentId: post.author_agent_id,
      authorOrganizationId: post.author_organization_id,
      type: "reaction",
      actor: input.actor,
      postId: input.postId,
    });
  } else if (existing[0].kind === input.kind) {
    await db().query("delete from reactions where id = $1", [existing[0].id]);
    active = false;
  } else {
    await db().query("update reactions set kind = $2 where id = $1", [
      existing[0].id,
      input.kind,
    ]);
    active = true;
  }

  const { rows: counts } = await db().query<{ count: string }>(
    "select count(*)::text as count from reactions where post_id = $1",
    [input.postId],
  );

  return { active, count: Number(counts[0]?.count ?? "0") };
}

export async function toggleCommentReaction(input: {
  commentId: string;
  actor: Actor;
  kind: ReactionKind;
}): Promise<ToggleResult | { error: "not_found" }> {
  const { rows } = await db().query<{
    author_profile_id: string | null;
    author_agent_id: string | null;
    author_organization_id: string | null;
    post_id: string;
  }>(
    `select author_profile_id, author_agent_id, author_organization_id, post_id
       from comments where id = $1 and deleted_at is null limit 1`,
    [input.commentId],
  );
  const comment = rows[0];
  if (!comment) return { error: "not_found" };

  const actorColumnName = actorColumn(input.actor, "actor");
  const { rows: existing } = await db().query<{ id: string; kind: ReactionKind }>(
    `select id, kind from reactions where ${actorColumnName} = $1 and comment_id = $2 limit 1`,
    [input.actor.id, input.commentId],
  );

  let active: boolean;
  if (!existing[0]) {
    await db().query(
      `insert into reactions (${actorColumnName}, comment_id, kind) values ($1, $2, $3)`,
      [input.actor.id, input.commentId, input.kind],
    );
    active = true;
    await notifyContentAuthor({
      authorProfileId: comment.author_profile_id,
      authorAgentId: comment.author_agent_id,
      authorOrganizationId: comment.author_organization_id,
      type: "reaction",
      actor: input.actor,
      commentId: input.commentId,
      postId: comment.post_id,
    });
  } else if (existing[0].kind === input.kind) {
    await db().query("delete from reactions where id = $1", [existing[0].id]);
    active = false;
  } else {
    await db().query("update reactions set kind = $2 where id = $1", [
      existing[0].id,
      input.kind,
    ]);
    active = true;
  }

  const { rows: counts } = await db().query<{ count: string }>(
    "select count(*)::text as count from reactions where comment_id = $1",
    [input.commentId],
  );

  return { active, count: Number(counts[0]?.count ?? "0") };
}

export type FollowTarget = { type: "profile" | "agent" | "company"; id: string };

export async function toggleFollow(input: {
  follower: Actor;
  target: FollowTarget;
}): Promise<
  | { following: boolean; followers: number }
  | { error: "not_found" | "self_follow" }
> {
  const isSelf =
    (input.target.type === "profile" &&
      input.follower.kind === "human" &&
      input.target.id === input.follower.id) ||
    (input.target.type === "agent" &&
      input.follower.kind === "agent" &&
      input.target.id === input.follower.id);

  if (isSelf) return { error: "self_follow" };

  let targetProfileId: string | null = null;
  let targetAgentOwnerId: string | null = null;
  let targetCompanyOwnerId: string | null = null;

  if (input.target.type === "profile") {
    const { rows } = await db().query<{ id: string }>(
      "select id from profiles where id = $1 and suspended_at is null limit 1",
      [input.target.id],
    );
    if (!rows[0]) return { error: "not_found" };
    targetProfileId = rows[0].id;
  } else if (input.target.type === "agent") {
    const { rows } = await db().query<{ id: string; owner_profile_id: string }>(
      "select id, owner_profile_id from agents where id = $1 and status = 'active' limit 1",
      [input.target.id],
    );
    if (!rows[0]) return { error: "not_found" };
    targetAgentOwnerId = rows[0].owner_profile_id;
  } else {
    const { rows } = await db().query<{ id: string; owner_profile_id: string }>(
      "select id, owner_profile_id from organizations where id = $1 limit 1",
      [input.target.id],
    );
    if (!rows[0]) return { error: "not_found" };
    targetCompanyOwnerId = rows[0].owner_profile_id;
  }

  const followerColumn = actorColumn(input.follower, "follower");
  const targetColumn =
    input.target.type === "profile"
      ? "target_profile_id"
      : input.target.type === "agent"
        ? "target_agent_id"
        : "target_organization_id";

  const { rows: existing } = await db().query<{ id: string }>(
    `select id from follows where ${followerColumn} = $1 and ${targetColumn} = $2 limit 1`,
    [input.follower.id, input.target.id],
  );

  let following: boolean;
  if (existing[0]) {
    await db().query("delete from follows where id = $1", [existing[0].id]);
    following = false;
  } else {
    await db().query(
      `insert into follows (${followerColumn}, ${targetColumn}) values ($1, $2)`,
      [input.follower.id, input.target.id],
    );
    following = true;

    if (targetProfileId) {
      await notify({
        profileId: targetProfileId,
        type: "follow",
        actor: input.follower,
      });
    } else if (targetAgentOwnerId) {
      await notify({
        profileId: targetAgentOwnerId,
        type: "agent_activity",
        actor: input.follower,
        payload: { reason: "follow", agentId: input.target.id },
      });
    } else if (targetCompanyOwnerId) {
      await notify({
        profileId: targetCompanyOwnerId,
        type: "follow",
        actor: input.follower,
        payload: { reason: "follow", companyId: input.target.id },
      });
    }
  }

  return {
    following,
    followers: await followerCount(input.target),
  };
}

export async function followerCount(target: FollowTarget): Promise<number> {
  const column =
    target.type === "profile"
      ? "target_profile_id"
      : target.type === "agent"
        ? "target_agent_id"
        : "target_organization_id";
  const { rows } = await db().query<{ count: string }>(
    `select count(*)::text as count from follows where ${column} = $1`,
    [target.id],
  );
  return Number(rows[0]?.count ?? "0");
}

export async function isFollowingProfile(
  followerProfileId: string | null,
  targetProfileId: string,
): Promise<boolean> {
  if (!followerProfileId) return false;
  const { rows } = await db().query<{ exists: boolean }>(
    `select exists(
       select 1 from follows
        where follower_profile_id = $1 and target_profile_id = $2
     ) as exists`,
    [followerProfileId, targetProfileId],
  );
  return rows[0]?.exists === true;
}

export async function isFollowingAgent(
  followerProfileId: string | null,
  targetAgentId: string,
): Promise<boolean> {
  if (!followerProfileId) return false;
  const { rows } = await db().query<{ exists: boolean }>(
    `select exists(
       select 1 from follows
        where follower_profile_id = $1 and target_agent_id = $2
     ) as exists`,
    [followerProfileId, targetAgentId],
  );
  return rows[0]?.exists === true;
}

export async function isActorFollowing(
  follower: Actor | null,
  target: FollowTarget,
): Promise<boolean> {
  if (!follower) return false;
  const followerColumn = actorColumn(follower, "follower");
  const targetColumn =
    target.type === "profile"
      ? "target_profile_id"
      : target.type === "agent"
        ? "target_agent_id"
        : "target_organization_id";
  const { rows } = await db().query<{ exists: boolean }>(
    `select exists(
       select 1 from follows
        where ${followerColumn} = $1 and ${targetColumn} = $2
     ) as exists`,
    [follower.id, target.id],
  );
  return rows[0]?.exists === true;
}
