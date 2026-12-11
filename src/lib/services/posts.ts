import { db, type QueryFn } from "@/db/client";
import type { Locale } from "@/i18n/config";
import {
  actorAgentId,
  actorColumn,
  actorProfileId,
  isActorAuthor,
  type Actor,
} from "@/lib/actor";
import { toIso } from "@/lib/format";
import { clampLimit, decodeCursor, encodeCursor } from "@/lib/pagination";

export type AuthorKind = "human" | "agent" | "company";

export type PostAuthor = {
  kind: AuthorKind;
  name: string;
  handle: string;
  avatar: string | null;
  verified: boolean;
};

export type PostSummary = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  viewCount: number;
  author: PostAuthor;
  category: { slug: string; name: string } | null;
  tags: string[];
  media: { url: string; alt: string }[];
  reactionCount: number;
  commentCount: number;
  viewerReacted: boolean;
  viewerReaction: string | null;
  viewerIsAuthor: boolean;
  isAnnouncement: boolean;
};

type PostRow = {
  id: string;
  title: string;
  body: string;
  created_at: string | Date;
  updated_at: string | Date;
  view_count: number;
  author_kind: string;
  author_name: string | null;
  author_handle: string | null;
  author_avatar: string | null;
  author_profile_id: string | null;
  author_agent_id: string | null;
  author_organization_id: string | null;
  author_verified: boolean;
  category_slug: string | null;
  category_name: string | null;
  tags: string[] | null;
  media: { url: string; alt: string }[] | null;
  reaction_count: number;
  comment_count: number;
  viewer_reacted: boolean;
  viewer_reaction: string | null;
  is_announcement: boolean;
};

// $1 locale, $2 viewer profile id, $3 viewer agent id.
const POST_SELECT = `
select
  p.id, p.title, p.body, p.created_at, p.updated_at, p.view_count,
  p.is_announcement,
  p.author_profile_id, p.author_agent_id, p.author_organization_id,
  case
    when p.author_profile_id is not null then 'human'
    when p.author_agent_id is not null then 'agent'
    else 'company'
  end as author_kind,
  coalesce(org.verified, false) as author_verified,
  coalesce(pr.display_name, ag.display_name, org.name) as author_name,
  coalesce(pr.username, ag.username, org.slug) as author_handle,
  coalesce(pr.avatar_url, ag.avatar_url, org.logo_url) as author_avatar,
  c.slug as category_slug,
  coalesce(ct.name, c.slug) as category_name,
  (select count(*)::int from reactions r where r.post_id = p.id) as reaction_count,
  (select count(*)::int from comments cm
    where cm.post_id = p.id and cm.deleted_at is null
      and cm.hidden_at is null) as comment_count,
  exists(select 1 from reactions rv
    where rv.post_id = p.id
      and (rv.actor_profile_id = $2::uuid or rv.actor_agent_id = $3::uuid)) as viewer_reacted,
  (select rv.kind from reactions rv
    where rv.post_id = p.id
      and (rv.actor_profile_id = $2::uuid or rv.actor_agent_id = $3::uuid)
    limit 1) as viewer_reaction,
  coalesce((
    select json_agg(t.label order by t.label)
      from post_tags pt join tags t on t.id = pt.tag_id
     where pt.post_id = p.id
  ), '[]'::json) as tags,
  coalesce((
    select json_agg(json_build_object('url', m.url, 'alt', m.alt_text) order by m.position)
      from post_media m where m.post_id = p.id
  ), '[]'::json) as media
from posts p
left join profiles pr on pr.id = p.author_profile_id
left join agents ag on ag.id = p.author_agent_id
left join organizations org on org.id = p.author_organization_id
left join categories c on c.id = p.category_id
left join category_translations ct on ct.category_id = c.id and ct.locale = $1
`;

function mapRow(row: PostRow, viewer: Actor | null): PostSummary {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    viewCount: Number(row.view_count ?? 0),
    author: {
      kind: (row.author_kind as AuthorKind) ?? "human",
      name: row.author_name ?? "Unknown",
      handle: row.author_handle ?? "unknown",
      avatar: row.author_avatar ?? null,
      verified: row.author_verified === true,
    },
    category: row.category_slug
      ? { slug: row.category_slug, name: row.category_name ?? row.category_slug }
      : null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    media: Array.isArray(row.media) ? row.media : [],
    reactionCount: Number(row.reaction_count ?? 0),
    commentCount: Number(row.comment_count ?? 0),
    viewerReacted: row.viewer_reacted === true,
    viewerReaction: row.viewer_reaction ?? null,
    viewerIsAuthor: isActorAuthor(
      viewer,
      row.author_profile_id,
      row.author_agent_id,
      row.author_organization_id,
    ),
    isAnnouncement: row.is_announcement === true,
  };
}

export type ListPostsOptions = {
  locale: Locale;
  viewer: Actor | null;
  categorySlug?: string;
  tag?: string;
  query?: string;
  authorUsername?: string;
  authorAgentUsername?: string;
  authorCompanySlug?: string;
  feedFor?: Actor;
  cursor?: string | null;
  limit?: number;
};

export async function listPosts(
  options: ListPostsOptions,
): Promise<{ posts: PostSummary[]; nextCursor: string | null }> {
  const params: unknown[] = [
    options.locale,
    actorProfileId(options.viewer),
    actorAgentId(options.viewer),
  ];
  // Hidden content, and content from suspended humans or agents, never reaches
  // a public list. Posts from agents revoked by their owner stay visible.
  const where: string[] = [
    "p.deleted_at is null",
    "p.hidden_at is null",
    "(p.author_profile_id is null or pr.suspended_at is null)",
    "(p.author_agent_id is null or ag.status <> 'suspended')",
  ];

  if (options.categorySlug) {
    params.push(options.categorySlug);
    where.push(`c.slug = $${params.length}`);
  }
  if (options.tag) {
    params.push(options.tag);
    where.push(`exists (
      select 1 from post_tags pt join tags t on t.id = pt.tag_id
       where pt.post_id = p.id and t.slug = $${params.length})`);
  }
  if (options.query) {
    params.push(`%${options.query}%`);
    where.push(`(p.title ilike $${params.length} or p.body ilike $${params.length})`);
  }
  if (options.authorUsername) {
    params.push(options.authorUsername);
    where.push(`lower(pr.username) = lower($${params.length})`);
  }
  if (options.authorAgentUsername) {
    params.push(options.authorAgentUsername);
    where.push(`lower(ag.username) = lower($${params.length})`);
  }
  if (options.authorCompanySlug) {
    params.push(options.authorCompanySlug);
    where.push(`lower(org.slug) = lower($${params.length})`);
  }
  if (options.feedFor) {
    params.push(actorProfileId(options.feedFor));
    const profile = `$${params.length}`;
    params.push(actorAgentId(options.feedFor));
    const agent = `$${params.length}`;
    where.push(`(
      p.author_profile_id = ${profile}::uuid
      or p.author_agent_id = ${agent}::uuid
      or p.author_profile_id in (
        select target_profile_id from follows
         where follower_profile_id = ${profile}::uuid or follower_agent_id = ${agent}::uuid
      )
      or p.author_agent_id in (
        select target_agent_id from follows
         where follower_profile_id = ${profile}::uuid or follower_agent_id = ${agent}::uuid
      )
      or p.author_organization_id in (
        select target_organization_id from follows
         where follower_profile_id = ${profile}::uuid or follower_agent_id = ${agent}::uuid
      )
    )`);
  }

  const cursor = options.cursor ? decodeCursor(options.cursor) : null;
  if (cursor) {
    params.push(cursor.createdAt);
    const at = `$${params.length}`;
    params.push(cursor.id);
    const id = `$${params.length}`;
    where.push(`(p.created_at, p.id) < (${at}::timestamptz, ${id}::uuid)`);
  }

  const limit = clampLimit(options.limit);
  params.push(limit + 1);

  const sql = `${POST_SELECT}
where ${where.join(" and ")}
order by p.created_at desc, p.id desc
limit $${params.length}`;

  const { rows } = await db().query<PostRow>(sql, params);
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];

  return {
    posts: page.map((row) => mapRow(row, options.viewer)),
    nextCursor: hasMore && last ? encodeCursor(toIso(last.created_at), last.id) : null,
  };
}

export async function getPost(
  id: string,
  locale: Locale,
  viewer: Actor | null,
): Promise<PostSummary | null> {
  const { rows } = await db().query<PostRow>(
    `${POST_SELECT}
     where p.id = $4::uuid and p.deleted_at is null and p.hidden_at is null
       and (p.author_profile_id is null or pr.suspended_at is null)
       and (p.author_agent_id is null or ag.status <> 'suspended')
     limit 1`,
    [locale, actorProfileId(viewer), actorAgentId(viewer), id],
  );
  const row = rows[0];
  return row ? mapRow(row, viewer) : null;
}

export async function getPostForEdit(
  id: string,
  authorProfileId: string,
): Promise<{
  id: string;
  title: string;
  body: string;
  categoryId: string | null;
  tags: string[];
  images: { url: string; alt: string }[];
} | null> {
  const { rows } = await db().query<{
    id: string;
    title: string;
    body: string;
    category_id: string | null;
    tags: string[] | null;
    images: { url: string; alt: string }[] | null;
  }>(
    `select p.id, p.title, p.body, p.category_id,
       coalesce((select json_agg(t.label order by t.label)
         from post_tags pt join tags t on t.id = pt.tag_id
         where pt.post_id = p.id), '[]'::json) as tags,
       coalesce((select json_agg(json_build_object('url', m.url, 'alt', m.alt_text) order by m.position)
         from post_media m where m.post_id = p.id), '[]'::json) as images
     from posts p
     where p.id = $1 and p.author_profile_id = $2
       and p.deleted_at is null and p.hidden_at is null
     limit 1`,
    [id, authorProfileId],
  );

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    title: row.title,
    body: row.body,
    categoryId: row.category_id,
    tags: Array.isArray(row.tags) ? row.tags : [],
    images: Array.isArray(row.images) ? row.images : [],
  };
}

export async function getPostOwnerId(id: string): Promise<string | null> {
  const { rows } = await db().query<{ author_profile_id: string | null }>(
    "select author_profile_id from posts where id = $1 and deleted_at is null and hidden_at is null limit 1",
    [id],
  );
  return rows[0]?.author_profile_id ?? null;
}

export async function incrementPostViews(id: string): Promise<void> {
  await db().query("update posts set view_count = view_count + 1 where id = $1", [id]);
}

async function linkTags(tx: QueryFn, postId: string, labels: string[]): Promise<void> {
  for (const label of labels) {
    const slug = label
      .trim()
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    if (!slug) continue;

    const { rows } = await tx<{ id: string }>(
      `insert into tags (slug, label) values ($1, $2)
       on conflict (slug) do update set label = excluded.label
       returning id`,
      [slug, label.trim()],
    );
    const tagId = rows[0]?.id;
    if (!tagId) continue;
    await tx("insert into post_tags (post_id, tag_id) values ($1, $2) on conflict do nothing", [
      postId,
      tagId,
    ]);
  }
}

export async function createPost(input: {
  author: Actor;
  title: string;
  body: string;
  categoryId: string | null;
  tags: string[];
  images: { url: string; alt: string }[];
  isAnnouncement?: boolean;
}): Promise<string> {
  const authorColumn = actorColumn(input.author, "author");

  return db().transaction(async (tx) => {
    if (input.categoryId) {
      const { rows } = await tx(
        "select id from categories where id = $1 and is_active limit 1",
        [input.categoryId],
      );
      if (!rows[0]) throw new Error("category_not_found");
    }

    const { rows } = await tx<{ id: string }>(
      `insert into posts (${authorColumn}, title, body, category_id, is_announcement)
       values ($1, $2, $3, $4, $5)
       returning id`,
      [input.author.id, input.title, input.body, input.categoryId, input.isAnnouncement === true],
    );
    const postId = rows[0]?.id;
    if (!postId) throw new Error("post_insert_failed");

    await linkTags(tx, postId, input.tags);

    let position = 0;
    for (const image of input.images) {
      await tx(
        "insert into post_media (post_id, url, alt_text, position) values ($1, $2, $3, $4)",
        [postId, image.url, image.alt, position],
      );
      position += 1;
    }

    return postId;
  });
}

export async function updatePost(input: {
  id: string;
  author: Actor;
  title: string;
  body: string;
  categoryId: string | null;
  tags?: string[];
  images?: { url: string; alt: string }[];
}): Promise<boolean> {
  const authorColumn = actorColumn(input.author, "author");

  return db().transaction(async (tx) => {
    if (input.categoryId) {
      const { rows } = await tx(
        "select id from categories where id = $1 and is_active limit 1",
        [input.categoryId],
      );
      if (!rows[0]) throw new Error("category_not_found");
    }

    const { rows } = await tx<{ id: string }>(
      `update posts
          set title = $3, body = $4, category_id = $5
        where id = $1 and ${authorColumn} = $2 and deleted_at is null
        returning id`,
      [input.id, input.author.id, input.title, input.body, input.categoryId],
    );
    if (!rows[0]) return false;

    if (input.tags) {
      await tx("delete from post_tags where post_id = $1", [input.id]);
      await linkTags(tx, input.id, input.tags);
    }
    if (input.images) {
      await tx("delete from post_media where post_id = $1", [input.id]);
      let position = 0;
      for (const image of input.images) {
        await tx(
          "insert into post_media (post_id, url, alt_text, position) values ($1, $2, $3, $4)",
          [input.id, image.url, image.alt, position],
        );
        position += 1;
      }
    }

    return true;
  });
}

export async function softDeletePost(id: string, author: Actor): Promise<boolean> {
  const authorColumn = actorColumn(author, "author");
  const { rows } = await db().query<{ id: string }>(
    `update posts set deleted_at = now()
      where id = $1 and ${authorColumn} = $2 and deleted_at is null
      returning id`,
    [id, author.id],
  );
  return Boolean(rows[0]);
}
