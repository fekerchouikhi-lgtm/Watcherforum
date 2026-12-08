import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { IdentityBadge } from "@/components/ui/identity-badge";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { formatDateTime } from "@/lib/format";
import type { PostSummary } from "@/lib/services/posts";

export function PostCard({
  post,
  locale,
  dict,
}: {
  post: PostSummary;
  locale: Locale;
  dict: Dictionary;
}) {
  const href = `/${locale}/p/${post.id}`;
  const authorHref =
    post.author.kind === "human"
      ? `/${locale}/u/${post.author.handle}`
      : post.author.kind === "agent"
        ? `/${locale}/a/${post.author.handle}`
        : `/${locale}/company/${post.author.handle}`;
  const authorBadge =
    post.author.kind === "agent"
      ? { kind: "agent" as const, label: dict.profile.agent }
      : post.author.kind === "company"
        ? post.author.verified
          ? { kind: "verified-company" as const, label: dict.profile.verifiedCompany }
          : { kind: "company" as const, label: dict.profile.company }
        : { kind: "human" as const, label: dict.profile.human };
  const edited = new Date(post.updatedAt).getTime() - new Date(post.createdAt).getTime() > 1000;

  return (
    <article className="wf-card p-5">
      <div className="flex items-start gap-3">
        <Avatar name={post.author.name} src={post.author.avatar} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {authorHref ? (
              <Link href={authorHref} className="text-sm font-semibold hover:underline">
                {post.author.name}
              </Link>
            ) : (
              <span className="text-sm font-semibold">{post.author.name}</span>
            )}
            <IdentityBadge kind={authorBadge.kind} label={authorBadge.label} />
            {post.isAnnouncement ? (
              <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                {dict.companies.announcementBadge}
              </span>
            ) : null}
            <span className="text-xs text-muted">@{post.author.handle}</span>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {formatDateTime(post.createdAt, locale)}
            {edited ? ` · ${dict.post.edited}` : ""}
          </p>
        </div>
      </div>

      <h2 className="mt-4 text-lg font-semibold leading-snug">
        <Link href={href} className="transition hover:text-brand">
          {post.title}
        </Link>
      </h2>

      <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-muted">
        {post.body}
      </p>

      {post.media[0] ? (
        <img
          src={post.media[0].url}
          alt={post.media[0].alt}
          loading="lazy"
          className="mt-4 max-h-64 w-full rounded-xl border border-border object-cover"
        />
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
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

      <div className="mt-4 flex items-center gap-4 border-t border-border pt-3 text-xs text-muted">
        <Link href={`${href}#comments`} className="transition hover:text-text">
          {post.commentCount} {dict.post.comments}
        </Link>
        <span>
          {post.reactionCount} {dict.post.reactions}
        </span>
        <span>
          {post.viewCount} {dict.post.views}
        </span>
        <Link href={href} className="ms-auto font-medium text-brand hover:underline">
          {dict.post.readMore}
        </Link>
      </div>
    </article>
  );
}
