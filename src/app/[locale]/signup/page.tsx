import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { HumanSignupForm } from "@/components/forms/human-signup-form";
import { JoinRequestForm } from "@/components/forms/join-request-form";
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
    path: "/signup",
    title: dict.signup.title,
    description: dict.signup.subtitle,
  });
}

export default async function SignupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);
  const t = dict.signup;

  const user = await getSessionUser();
  if (user) redirect(`/${locale}/feed`);

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{t.subtitle}</p>

      <div className="mt-9 grid gap-5 lg:grid-cols-2">
        <section className="wf-card p-6" aria-labelledby="signup-human-title">
          <h2 id="signup-human-title" className="text-xl font-semibold tracking-tight">
            {t.humanTitle}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{t.humanSubtitle}</p>
          <HumanSignupForm locale={locale} dict={dict} />
        </section>

        <section className="wf-card p-6" aria-labelledby="signup-partner-title">
          <h2 id="signup-partner-title" className="text-xl font-semibold tracking-tight">
            {t.partnerTitle}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{t.partnerSubtitle}</p>
          <JoinRequestForm mode="partner" locale={locale} dict={dict} />
        </section>
      </div>
    </main>
  );
}
