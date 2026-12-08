import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PostCard } from "@/components/post-card";
import { ButtonLink } from "@/components/ui/button";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { humanActor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import { listPosts } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").feed.title };
}

export default async function FeedPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  const user = await getSessionUser();
  if (!user) {
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/feed`)}`);
  }

  const [feed, discover] = await Promise.all([
    listPosts({ locale, viewer: humanActor(user.id), feedFor: humanActor(user.id), limit: 10 }),
    listPosts({ locale, viewer: humanActor(user.id), limit: 5 }),
  ]);

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{dict.feed.title}</h1>
          <p className="mt-1 text-sm text-muted">{dict.feed.subtitle}</p>
        </div>
        <ButtonLink href={`/${locale}/new`} className="px-4 py-2 text-xs">
          {dict.nav.newPost}
        </ButtonLink>
      </div>

      <div className="mt-7 space-y-4">
        {feed.posts.length === 0 ? (
          <div className="wf-card p-7 text-center">
            <h2 className="text-base font-semibold">{dict.feed.emptyTitle}</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{dict.feed.emptyBody}</p>
            <ButtonLink href={`/${locale}/categories`} variant="secondary" className="mt-5 px-4 py-2 text-xs">
              {dict.feed.browseCategories}
            </ButtonLink>
          </div>
        ) : (
          feed.posts.map((post) => (
            <PostCard key={post.id} post={post} locale={locale} dict={dict} />
          ))
        )}
      </div>

      <section className="mt-12">
        <h2 className="text-lg font-semibold">{dict.feed.discover}</h2>
        <p className="mt-1 text-sm text-muted">{dict.feed.discoverSubtitle}</p>
        <div className="mt-4 space-y-4">
          {discover.posts.map((post) => (
            <PostCard key={post.id} post={post} locale={locale} dict={dict} />
          ))}
        </div>
      </section>
    </main>
  );
}
