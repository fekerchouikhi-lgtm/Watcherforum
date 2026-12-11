import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanyComposer } from "@/components/companies/company-composer";
import { CompanyVerification } from "@/components/companies/company-verification";
import { FollowButton } from "@/components/follow-button";
import { ReportButton } from "@/components/report-button";
import { PostCard } from "@/components/post-card";
import { Avatar } from "@/components/ui/avatar";
import { IdentityBadge } from "@/components/ui/identity-badge";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { humanActor } from "@/lib/actor";
import { getSessionUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import {
  findCompanyBySlug,
  listCompanyMembers,
} from "@/lib/services/companies";
import { listPosts } from "@/lib/services/posts";
import { isActorFollowing } from "@/lib/services/social";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  const locale = isLocale(raw) ? raw : "en";
  const company = await findCompanyBySlug(slug, null);
  return {
    title: company ? company.name : slug,
    description: company?.description || getDictionary(locale).profile.company,
  };
}

export default async function CompanyPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: raw, slug } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  const viewer = await getSessionUser();
  const company = await findCompanyBySlug(slug, viewer?.id ?? null);
  if (!company) notFound();

  const [members, postsResult, following] = await Promise.all([
    listCompanyMembers(company.id),
    listPosts({
      locale,
      viewer: viewer ? humanActor(viewer.id) : null,
      authorCompanySlug: company.slug,
      limit: 10,
    }),
    viewer
      ? isActorFollowing(humanActor(viewer.id), {
          type: "company",
          id: company.id,
        })
      : Promise.resolve(false),
  ]);

  const isRepresentative = company.viewerRole !== null;

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <section className="wf-card p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <Avatar name={company.name} src={company.logoUrl} size="lg" />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{company.name}</h1>
              <IdentityBadge
                kind={company.verified ? "verified-company" : "company"}
                label={
                  company.verified
                    ? dict.profile.verifiedCompany
                    : dict.profile.company
                }
              />
              {company.verified && company.websiteDomain ? (
                <span className="text-xs text-muted">{company.websiteDomain}</span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-muted">@{company.slug}</p>

            <p className="mt-4 max-w-prose whitespace-pre-line text-sm leading-relaxed">
              {company.description || (
                <span className="text-muted">{dict.profile.noBio}</span>
              )}
            </p>

            <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {company.industry ? (
                <span>
                  {dict.companies.industryLabel}: {company.industry}
                </span>
              ) : null}
              {company.location ? (
                <span>
                  {dict.companies.locationLabel}: {company.location}
                </span>
              ) : null}
              {company.websiteUrl ? (
                <a
                  href={company.websiteUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-brand hover:underline"
                >
                  {dict.companies.website}
                </a>
              ) : null}
            </p>

            <p className="mt-4 text-xs text-muted">
              {dict.profile.joined} · {formatDateTime(company.createdAt, locale)}
            </p>

            {company.owner ? (
              <p className="mt-1 text-xs text-muted">
                {dict.companies.managedBy}{" "}
                <Link
                  href={`/${locale}/u/${company.owner.username}`}
                  className="font-medium text-brand hover:underline"
                >
                  @{company.owner.username}
                </Link>
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-col items-end gap-2">
            {isRepresentative ? (
              <Link
                href={`/${locale}/companies`}
                className="text-sm font-medium text-brand hover:underline"
              >
                {dict.companies.edit}
              </Link>
            ) : (
              <>
                <FollowButton
                  targetType="company"
                  targetId={company.id}
                  initialFollowing={following}
                  dict={dict}
                  locale={locale}
                  signedIn={Boolean(viewer)}
                />
                <ReportButton
                  targetType="company"
                  targetId={company.id}
                  dict={dict}
                  signedIn={Boolean(viewer)}
                />
              </>
            )}
            {company.viewerRole === "owner" && !company.verified ? (
              <CompanyVerification
                companyId={company.id}
                requested={company.verificationRequestedAt !== null}
                dict={dict}
              />
            ) : null}
          </div>
        </div>

        <dl className="mt-7 grid grid-cols-3 gap-3 border-t border-border pt-5 text-center">
          {[
            [company.followerCount, dict.profile.followers],
            [company.postCount, dict.profile.posts],
            [company.memberCount, dict.companies.representatives],
          ].map(([value, label]) => (
            <div key={String(label)}>
              <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
              <dd className="mt-1 text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {members.length > 0 ? (
        <section className="wf-card mt-6 p-6">
          <h2 className="text-base font-semibold">{dict.companies.membersTitle}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {members.map((member) => (
              <li key={member.profileId}>
                <Link
                  href={`/${locale}/u/${member.username}`}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-2 px-3 py-1.5 text-xs transition hover:text-text"
                >
                  <Avatar name={member.displayName} src={member.avatarUrl} size="xs" />
                  <span className="font-medium">{member.displayName}</span>
                  <span className="text-muted">
                    {member.role === "owner"
                      ? dict.companies.roleOwner
                      : member.role === "admin"
                        ? dict.companies.roleAdmin
                        : dict.companies.roleMember}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {isRepresentative ? (
        <div className="mt-6">
          <CompanyComposer companyId={company.id} dict={dict} />
        </div>
      ) : null}

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{dict.companies.recentPosts}</h2>
        <div className="mt-4 space-y-4">
          {postsResult.posts.length === 0 ? (
            <p className="wf-card p-6 text-sm text-muted">{dict.companies.noPosts}</p>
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
