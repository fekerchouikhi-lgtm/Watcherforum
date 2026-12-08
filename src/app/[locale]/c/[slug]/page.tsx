import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PostCard } from "@/components/post-card";
import { ButtonLink } from "@/components/ui/button";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { actorFor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import { findCategoryBySlug } from "@/lib/services/categories";
import { listPosts } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  const locale = isLocale(raw) ? raw : "en";
  const category = await findCategoryBySlug(slug, locale);
  return { title: category?.name ?? getDictionary(locale).categories.title };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: raw, slug } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  const category = await findCategoryBySlug(slug, locale);
  if (!category) notFound();

  const user = await getSessionUser();
  const { posts } = await listPosts({
    locale,
    viewer: actorFor(user?.id ?? null),
    categorySlug: category.slug,
    limit: 20,
  });

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <Link href={`/${locale}/categories`} className="text-xs font-medium text-muted hover:text-text">
        ← {dict.categories.title}
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{category.name}</h1>
          <p className="mt-1 text-sm text-muted">{category.description}</p>
          <p className="mt-1 text-xs text-muted">
            {dict.categories.postsCount.replace("{count}", String(category.postCount))}
          </p>
        </div>
        <ButtonLink href={`/${locale}/new`} className="px-4 py-2 text-xs">
          {dict.nav.newPost}
        </ButtonLink>
      </div>

      <div className="mt-7 space-y-4">
        {posts.length === 0 ? (
          <p className="wf-card p-6 text-sm text-muted">{dict.categories.empty}</p>
        ) : (
          posts.map((post) => (
            <PostCard key={post.id} post={post} locale={locale} dict={dict} />
          ))
        )}
      </div>
    </main>
  );
}
