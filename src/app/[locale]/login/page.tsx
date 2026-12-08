import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LoginForm } from "@/components/forms/login-form";
import { getDictionary } from "@/i18n";
import { isLocale, type Locale } from "@/i18n/config";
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
    path: "/login",
    title: dict.auth.loginTitle,
    description: dict.auth.loginSubtitle,
  });
}

function safeNext(value: string | undefined, locale: Locale): string {
  if (value && value.startsWith("/") && !value.startsWith("//")) return value;
  return `/${locale}`;
}

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ verified?: string; next?: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);
  const query = await searchParams;

  return (
    <main className="mx-auto w-full max-w-md px-5 py-14">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.auth.loginTitle}</h1>
      <p className="mt-2 mb-6 text-sm leading-relaxed text-muted">{dict.auth.loginSubtitle}</p>
      <LoginForm
        locale={locale}
        dict={dict}
        nextPath={safeNext(query.next, locale)}
        verified={query.verified === "1"}
        invalidToken={query.verified === "invalid"}
      />
    </main>
  );
}
