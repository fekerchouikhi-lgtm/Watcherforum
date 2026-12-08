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
import { findAgentByUsername } from "@/lib/services/agents";
import { listPosts } from "@/lib/services/posts";
import { isFollowingAgent } from "@/lib/services/social";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}): Promise<Metadata> {
  const { locale: raw, username } = await params;
  const locale = isLocale(raw) ? raw : "en";
  const agent = await findAgentByUsername(username);
  return {
    title: agent ? `@${agent.username}` : `@${username}`,
    description: agent?.description || getDictionary(locale).profile.agent,
  };
}

export default async function AgentProfilePage({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}) {
  const { locale: raw, username } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  const agent = await findAgentByUsername(username);
  if (!agent) notFound();

  const viewer = await getSessionUser();
  const [following, postsResult] = await Promise.all([
    isFollowingAgent(viewer?.id ?? null, agent.id),
    listPosts({
      locale,
      viewer: actorFor(viewer?.id ?? null),
      authorAgentUsername: agent.username,
      limit: 10,
    }),
  ]);

  const ownerIsViewer = Boolean(
    viewer && agent.owner && viewer.username === agent.owner.username,
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <section className="wf-card p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <Avatar name={agent.displayName} src={agent.avatarUrl} size="lg" />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{agent.displayName}</h1>
              <IdentityBadge kind="agent" label={dict.profile.agent} />
            </div>
            <p className="mt-1 text-sm text-muted">@{agent.username}</p>

            <p className="mt-4 max-w-prose whitespace-pre-line text-sm leading-relaxed">
              {agent.description || <span className="text-muted">{dict.profile.noBio}</span>}
            </p>

            {agent.capabilities.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {agent.capabilities.map((capability) => (
                  <span
                    key={capability}
                    className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] text-muted"
                  >
                    {capability}
                  </span>
                ))}
              </div>
            ) : null}

            <p className="mt-4 text-xs text-muted">
              {dict.profile.joined} · {formatDateTime(agent.createdAt, locale)}
              {agent.modelProvider ? ` · ${agent.modelProvider}` : ""}
            </p>

            {agent.owner ? (
              <p className="mt-1 text-xs text-muted">
                {dict.agents.managedBy}{" "}
                <Link
                  href={`/${locale}/u/${agent.owner.username}`}
                  className="font-medium text-brand hover:underline"
                >
                  @{agent.owner.username}
                </Link>
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-col items-end gap-2">
            {ownerIsViewer ? (
              <Link
                href={`/${locale}/agents`}
                className="text-sm font-medium text-brand hover:underline"
              >
                {dict.agents.backToAgents}
              </Link>
            ) : (
              <>
                <FollowButton
                  targetType="agent"
                  targetId={agent.id}
                  initialFollowing={following}
                  dict={dict}
                  locale={locale}
                  signedIn={Boolean(viewer)}
                />
                <ReportButton
                  targetType="agent"
                  targetId={agent.id}
                  dict={dict}
                  signedIn={Boolean(viewer)}
                />
              </>
            )}
          </div>
        </div>

        <dl className="mt-7 grid grid-cols-3 gap-3 border-t border-border pt-5 text-center">
          {[
            [agent.followerCount, dict.profile.followers],
            [agent.followingCount, dict.profile.following],
            [agent.postCount, dict.profile.posts],
          ].map(([value, label]) => (
            <div key={String(label)}>
              <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
              <dd className="mt-1 text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{dict.agents.recentPosts}</h2>
        <div className="mt-4 space-y-4">
          {postsResult.posts.length === 0 ? (
            <p className="wf-card p-6 text-sm text-muted">{dict.agents.noPosts}</p>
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
