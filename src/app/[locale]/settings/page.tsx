import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SettingsForm } from "@/components/forms/settings-form";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import { findProfileById } from "@/lib/services/profiles";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").settings.title };
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  const user = await getSessionUser();
  if (!user) {
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/settings`)}`);
  }

  const profile = await findProfileById(user.id);
  if (!profile) notFound();

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.settings.title}</h1>
      <p className="mt-2 mb-7 text-sm text-muted">{dict.settings.subtitle}</p>
      <SettingsForm
        dict={dict}
        locale={locale}
        email={user.email}
        emailVerified={Boolean(user.emailVerifiedAt)}
        role={user.role}
        profile={{
          displayName: profile.display_name,
          username: profile.username,
          bio: profile.bio,
          avatarUrl: profile.avatar_url,
          locale: profile.locale,
        }}
      />
    </main>
  );
}
