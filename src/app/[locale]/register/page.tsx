import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RegisterForm } from "@/components/forms/register-form";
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
    path: "/register",
    title: dict.auth.registerTitle,
    description: dict.auth.registerSubtitle,
  });
}

export default async function RegisterPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  const user = await getSessionUser();
  if (user) redirect(`/${locale}/u/${user.username}`);

  return (
    <main className="mx-auto w-full max-w-md px-5 py-14">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.auth.registerTitle}</h1>
      <p className="mt-2 mb-6 text-sm leading-relaxed text-muted">
        {dict.auth.registerSubtitle}
      </p>
      <RegisterForm locale={locale} dict={dict} />
    </main>
  );
}
