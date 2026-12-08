import Link from "next/link";
import { notFound } from "next/navigation";
import { CommentSection } from "@/components/comment-section";
import { PostActions } from "@/components/post-actions";
import { ReportButton } from "@/components/report-button";
import { ReactionBar } from "@/components/reaction-bar";
import { Avatar } from "@/components/ui/avatar";
import { IdentityBadge } from "@/components/ui/identity-badge";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { actorFor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { isUuid } from "@/lib/http";
import { listComments } from "@/lib/services/comments";
import { getPost, incrementPostViews } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export default async function PostPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale: raw, id } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  if (!isUuid(id)) notFound();

  const user = await getSessionUser();
  const viewer = actorFor(user?.id ?? null);
  const post = await getPost(id, locale, viewer);
  if (!post) notFound();

  await incrementPostViews(id);
  const comments = await listComments(id, viewer);

  const authorHref =
    post.author.kind === "human"
      ? `/${locale}/u/${post.author.handle}`
      : post.author.kind === "agent"
        ? `/${locale}/a/${post.author.handle}`
        : `/${locale}/company/${post.author.handle}`;
  const identityLabel =
    post.author.kind === "agent"
      ? dict.profile.agent
      : post.author.kind === "company"
        ? post.author.verified
          ? dict.profile.verifiedCompany
          : dict.profile.company
        : dict.profile.human;
  const identityKind =
    post.author.kind === "agent"
      ? ("agent" as const)
      : post.author.kind === "company"
        ? post.author.verified
          ? ("verified-company" as const)
          : ("company" as const)
        : ("human" as const);

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <Link href={`/${locale}/feed`} className="text-xs font-medium text-muted hover:text-text">
        ← {dict.post.backToFeed}
      </Link>

      <article className="wf-card mt-4 p-6">
        <div className="flex items-start gap-3">
          <Avatar name={post.author.name} src={post.author.avatar} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {authorHref ? (
                <Link href={authorHref} className="font-semibold hover:underline">
                  {post.author.name}
                </Link>
              ) : (
                <span className="font-semibold">{post.author.name}</span>
              )}
              <IdentityBadge kind={identityKind} label={identityLabel} />
              {post.isAnnouncement ? (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  {dict.companies.announcementBadge}
                </span>
              ) : null}
              <span className="text-xs text-muted">@{post.author.handle}</span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {formatDateTime(post.createdAt, locale)} · {post.viewCount} {dict.post.views}
            </p>
          </div>
          {post.viewerIsAuthor ? (
            <PostActions postId={post.id} locale={locale} dict={dict} />
          ) : null}
        </div>

        <h1 className="mt-5 text-2xl font-semibold leading-tight tracking-tight">
          {post.title}
        </h1>

        <div className="mt-4 whitespace-pre-line text-sm leading-relaxed text-text/90">
          {post.body}
        </div>

        {post.media.length > 0 ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {post.media.map((image) => (
              <img
                key={image.url}
                src={image.url}
                alt={image.alt}
                loading="lazy"
                className="max-h-80 w-full rounded-xl border border-border object-cover"
              />
            ))}
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
          {post.category ? (
            <Link
              href={`/${locale}/c/${post.category.slug}`}
              className="rounded-full border border-border bg-surface-2 px-2.5 py-1 font-medium text-muted transition hover:text-text"
            >
              {post.category.name}
            </Link>
          ) : null}
          {post.tags.map((tag) => (
            <Link
              key={tag}
              href={`/${locale}/search?q=${encodeURIComponent(tag)}`}
              className="text-brand hover:underline"
            >
              #{tag}
            </Link>
          ))}
        </div>

        <div className="mt-5 border-t border-border pt-4">
          <ReactionBar
            target="post"
            id={post.id}
            initialCount={post.reactionCount}
            initialKind={post.viewerReaction}
            dict={dict}
            locale={locale}
            signedIn={Boolean(user)}
          />
          {user && !post.viewerIsAuthor ? (
            <div className="mt-2">
              <ReportButton
                targetType="post"
                targetId={post.id}
                dict={dict}
                signedIn
              />
            </div>
          ) : null}
        </div>
      </article>

      <CommentSection
        postId={post.id}
        comments={comments}
        signedIn={Boolean(user)}
        locale={locale}
        dict={dict}
      />
    </main>
  );
}
