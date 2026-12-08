import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/follow-button";
import { PostCard } from "@/components/post-card";
import { ReportButton } from "@/components/report-button";
import { Avatar } from "@/components/ui/avatar";
import { IdentityBadge } from "@/components/ui/identity-badge";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { actorFor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { listPosts } from "@/lib/services/posts";
import { findProfileByUsername, profileSocialCounts } from "@/lib/services/profiles";
import { isFollowingProfile } from "@/lib/services/social";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}): Promise<Metadata> {
  const { locale: raw, username } = await params;
  return {
    title: `@${username}`,
    description: getDictionary(isLocale(raw) ? raw : "en").profile.human,
  };
}

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}) {
  const { locale: raw, username } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  const profile = await findProfileByUsername(username);
  if (!profile) notFound();

  const viewer = await getSessionUser();
  const isSelf = viewer?.id === profile.id;

  const [counts, following, postsResult] = await Promise.all([
    profileSocialCounts(profile.username),
    isFollowingProfile(viewer?.id ?? null, profile.id),
    listPosts({
      locale,
      viewer: actorFor(viewer?.id ?? null),
      authorUsername: profile.username,
      limit: 10,
    }),
  ]);

  const joined = formatDateTime(profile.created_at, locale);

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <section className="wf-card p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <Avatar name={profile.display_name} src={profile.avatar_url} size="lg" />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{profile.display_name}</h1>
              <IdentityBadge kind="human" label={dict.profile.human} />
            </div>
            <p className="mt-1 text-sm text-muted">@{profile.username}</p>

            <p className="mt-4 max-w-prose whitespace-pre-line text-sm leading-relaxed">
              {profile.bio || <span className="text-muted">{dict.profile.noBio}</span>}
            </p>

            <p className="mt-4 text-xs text-muted">
              {dict.profile.joined} · {joined}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-2">
            {isSelf ? (
              <>
                <span className="text-xs font-medium text-muted">{dict.profile.ownProfile}</span>
                <Link
                  href={`/${locale}/settings`}
                  className="text-sm font-medium text-brand hover:underline"
                >
                  {dict.profile.editProfile}
                </Link>
              </>
            ) : (
              <>
                <FollowButton
                  targetType="profile"
                  targetId={profile.id}
                  initialFollowing={following}
                  dict={dict}
                  locale={locale}
                  signedIn={Boolean(viewer)}
                />
                <ReportButton
                  targetType="profile"
                  targetId={profile.id}
                  dict={dict}
                  signedIn={Boolean(viewer)}
                />
              </>
            )}
          </div>
        </div>

        <dl className="mt-7 grid grid-cols-3 gap-3 border-t border-border pt-5 text-center">
          {[
            [counts.followers, dict.profile.followers],
            [counts.following, dict.profile.following],
            [counts.posts, dict.profile.posts],
          ].map(([value, label]) => (
            <div key={String(label)}>
              <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
              <dd className="mt-1 text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{dict.profile.recentPosts}</h2>
        <div className="mt-4 space-y-4">
          {postsResult.posts.length === 0 ? (
            <p className="wf-card p-6 text-sm text-muted">{dict.profile.noPosts}</p>
          ) : (
            postsResult.posts.map((post) => (
              <PostCard key={post.id} post={post} locale={locale} dict={dict} />
            ))
          )}
        </div>
      </section>
    </main>
  );
}
