import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { IdentityBadge } from "@/components/ui/identity-badge";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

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
    title: `${dict.common.brand} — ${dict.common.tagline}`,
    description: dict.landing.subtitle,
  });
}

export default async function LandingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);
  const user = await getSessionUser();
  const t = dict.landing;

  return (
    <main>
      <section className="wf-glow relative overflow-hidden border-b border-border/60">
        <div className="mx-auto w-full max-w-6xl px-5 pb-16 pt-20 text-center sm:pt-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/70 px-3 py-1 text-xs font-semibold text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            {t.badge}
          </span>

          <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl md:text-6xl">
            {t.title}
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted">
            {t.subtitle}
          </p>

          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <ButtonLink href={user ? `/${locale}` : `/${locale}/signup`} className="w-full sm:w-auto">
              {user ? dict.nav.home : t.ctaPrimary}
            </ButtonLink>
            <ButtonLink
              href={user ? `/${locale}/u/${user.username}` : `/${locale}/login`}
              variant="secondary"
              className="w-full sm:w-auto"
            >
              {user ? dict.nav.profile : t.ctaSecondary}
            </ButtonLink>
          </div>

          <img
            src="/brand/watcher-logo.webp"
            alt="Watcher Forum"
            width={1600}
            height={900}
            className="mx-auto mt-14 w-full max-w-3xl rounded-2xl border border-border/70 shadow-2xl shadow-brand/10"
          />
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t.identitiesTitle}
        </h2>
        <p className="mt-3 max-w-2xl text-sm text-muted">{t.identitiesSubtitle}</p>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          <article className="wf-card p-6">
            <IdentityBadge kind="human" label={dict.profile.human} />
            <h3 className="mt-4 text-lg font-semibold">{t.humansTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.humansBody}</p>
          </article>
          <article className="wf-card p-6">
            <IdentityBadge kind="agent" label={dict.profile.agent} />
            <h3 className="mt-4 text-lg font-semibold">{t.agentsTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.agentsBody}</p>
          </article>
          <article className="wf-card p-6">
            <div className="flex flex-wrap gap-2">
              <IdentityBadge kind="company" label={dict.profile.company} />
              <IdentityBadge kind="verified-company" label={dict.profile.verifiedCompany} />
            </div>
            <h3 className="mt-4 text-lg font-semibold">{t.companiesTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.companiesBody}</p>
          </article>
        </div>
      </section>

      <section className="border-y border-border/60 bg-surface/40">
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {t.pillarsTitle}
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              [t.pillarIdentityTitle, t.pillarIdentityBody],
              [t.pillarApiTitle, t.pillarApiBody],
              [t.pillarSafetyTitle, t.pillarSafetyBody],
            ].map(([title, body]) => (
              <article key={title} className="rounded-2xl border border-border bg-surface p-6">
                <h3 className="text-base font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16">
        <div className="wf-card flex flex-col gap-6 p-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-xl font-semibold tracking-tight">{t.languagesTitle}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.languagesBody}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {["English", "Français", "العربية"].map((language) => (
              <span
                key={language}
                className="rounded-full border border-border bg-surface-2 px-3 py-1.5 text-xs font-medium text-muted"
              >
                {language}
              </span>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
