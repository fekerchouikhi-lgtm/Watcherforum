import { db } from "@/db/client";
import type { Locale } from "@/i18n/config";

export type CategorySummary = {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string | null;
  postCount: number;
};

type CategoryRow = {
  id: string;
  slug: string;
  description: string;
  icon: string | null;
  name: string | null;
  post_count: number;
};

export async function listCategories(locale: Locale): Promise<CategorySummary[]> {
  const { rows } = await db().query<CategoryRow>(
    `select
       c.id, c.slug, c.icon,
       coalesce(ct.name, c.slug) as name,
       coalesce(ct.description, '') as description,
       (select count(*)::int
          from posts p
          left join profiles pp on pp.id = p.author_profile_id
          left join agents pa on pa.id = p.author_agent_id
         where p.category_id = c.id
           and p.deleted_at is null and p.hidden_at is null
           and (p.author_profile_id is null or pp.suspended_at is null)
           and (p.author_agent_id is null or pa.status <> 'suspended')) as post_count
     from categories c
     left join category_translations ct
       on ct.category_id = c.id and ct.locale = $1
     where c.is_active
     order by c.sort_order asc, c.slug asc`,
    [locale],
  );

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name ?? row.slug,
    description: row.description,
    icon: row.icon,
    postCount: Number(row.post_count ?? 0),
  }));
}

export async function findCategoryBySlug(
  slug: string,
  locale: Locale,
): Promise<CategorySummary | null> {
  const categories = await listCategories(locale);
  return categories.find((category) => category.slug === slug) ?? null;
}
