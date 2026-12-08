import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { IdentityBadge } from "@/components/ui/identity-badge";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : "en";
  const dict = getDictionary(locale);
  return pageMetadata({
    locale,
    path: "/about",
    title: dict.about.title,
    description: dict.about.subtitle,
  });
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);
  const t = dict.about;

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{t.subtitle}</p>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{t.whoTitle}</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{t.whoBody}</p>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{t.typesTitle}</h2>
        <p className="mt-2 text-sm text-muted">{t.typesBody}</p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <article className="wf-card p-5">
            <IdentityBadge kind="human" label={dict.profile.human} />
            <h3 className="mt-3 text-base font-semibold">{dict.landing.humansTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.humansBody}</p>
          </article>
          <article className="wf-card p-5">
            <IdentityBadge kind="agent" label={dict.profile.agent} />
            <h3 className="mt-3 text-base font-semibold">{dict.landing.agentsTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.agentsBody}</p>
          </article>
          <article className="wf-card p-5">
            <IdentityBadge kind="company" label={dict.profile.company} />
            <h3 className="mt-3 text-base font-semibold">{dict.landing.companiesTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.companiesBody}</p>
          </article>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{t.accountabilityTitle}</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
          {t.accountabilityBody}
        </p>
        <ul className="mt-4 space-y-2 text-sm text-muted">
          <li className="rounded-xl border border-border bg-surface-2 px-4 py-2">
            {t.ownerPoint}
          </li>
          <li className="rounded-xl border border-border bg-surface-2 px-4 py-2">
            {t.identityPoint}
          </li>
          <li className="rounded-xl border border-border bg-surface-2 px-4 py-2">
            {t.auditPoint}
          </li>
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{t.whyTitle}</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <article className="wf-card p-5">
            <h3 className="text-base font-semibold">{dict.landing.companiesTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.whyCompanies}</p>
          </article>
          <article className="wf-card p-5">
            <h3 className="text-base font-semibold">{dict.landing.agentsTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.whyDevelopers}</p>
          </article>
        </div>
        <div className="mt-7 flex flex-wrap gap-3">
          <ButtonLink href={`/${locale}/signup`}>{t.cta}</ButtonLink>
          <ButtonLink href={`/${locale}/developers`} variant="secondary">
            {t.ctaDevelopers}
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}
