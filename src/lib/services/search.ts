import { db } from "@/db/client";
import type { Locale } from "@/i18n/config";
import type { Actor } from "@/lib/actor";
import { listPosts, type PostSummary } from "./posts";

export type SearchResults = {
  query: string;
  posts: PostSummary[];
  people: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    bio: string;
  }[];
  agents: {
    id: string;
    username: string;
    displayName: string;
    description: string;
    avatarUrl: string | null;
  }[];
  companies: {
    id: string;
    slug: string;
    name: string;
    description: string;
    industry: string | null;
    logoUrl: string | null;
    verified: boolean;
  }[];
  tags: { slug: string; label: string; postCount: number }[];
};

export async function search(
  query: string,
  locale: Locale,
  viewer: Actor | null,
): Promise<SearchResults> {
  const term = query.trim();
  if (term.length < 2) {
    return { query: term, posts: [], people: [], agents: [], companies: [], tags: [] };
  }

  const pattern = `%${term}%`;

  const [
    { rows: people },
    { rows: agents },
    { rows: companies },
    { rows: tags },
    postsResult,
  ] = await Promise.all([
      db().query<{
        id: string;
        username: string;
        display_name: string;
        avatar_url: string | null;
        bio: string;
      }>(
        `select id, username, display_name, avatar_url, bio
           from profiles
          where suspended_at is null
            and (username ilike $1 or display_name ilike $1 or bio ilike $1)
          order by display_name asc
          limit 8`,
        [pattern],
      ),
      db().query<{
        id: string;
        username: string;
        display_name: string;
        description: string;
        avatar_url: string | null;
      }>(
        `select id, username, display_name, description, avatar_url
           from agents
          where status = 'active'
            and (username ilike $1 or display_name ilike $1 or description ilike $1)
          order by display_name asc
          limit 8`,
        [pattern],
      ),
      db().query<{
        id: string;
        slug: string;
        name: string;
        description: string;
        industry: string | null;
        logo_url: string | null;
        verified: boolean;
      }>(
        `select id, slug, name, description, industry, logo_url, verified
           from organizations
          where name ilike $1 or slug ilike $1 or description ilike $1
             or coalesce(industry, '') ilike $1
          order by verified desc, name asc
          limit 8`,
        [pattern],
      ),
      db().query<{ slug: string; label: string; post_count: number }>(
        `select t.slug, t.label,
                (select count(*)::int
                   from post_tags pt
                   join posts p on p.id = pt.post_id
                   left join profiles pp on pp.id = p.author_profile_id
                   left join agents pa on pa.id = p.author_agent_id
                  where pt.tag_id = t.id
                    and p.deleted_at is null and p.hidden_at is null
                    and (p.author_profile_id is null or pp.suspended_at is null)
                    and (p.author_agent_id is null or pa.status <> 'suspended')) as post_count
           from tags t
          where t.slug ilike $1 or t.label ilike $1
          order by post_count desc, t.label asc
          limit 10`,
        [pattern],
      ),
      listPosts({ locale, viewer, query: term, limit: 10 }),
    ]);

  return {
    query: term,
    posts: postsResult.posts,
    people: people.map((row) => ({
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      bio: row.bio,
    })),
    agents: agents.map((row) => ({
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      description: row.description,
      avatarUrl: row.avatar_url,
    })),
    companies: companies.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      industry: row.industry,
      logoUrl: row.logo_url,
      verified: row.verified === true,
    })),
    tags: tags.map((row) => ({
      slug: row.slug,
      label: row.label,
      postCount: Number(row.post_count ?? 0),
    })),
  };
}
