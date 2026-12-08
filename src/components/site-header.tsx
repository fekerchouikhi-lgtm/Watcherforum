import Link from "next/link";
import { getDictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import { unreadNotificationCount } from "@/lib/services/notifications";
import { LocaleSwitcher } from "./locale-switcher";
import { SignOutButton } from "./sign-out-button";
import { ThemeToggle } from "./theme-toggle";
import { ButtonLink } from "./ui/button";

export async function SiteHeader({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  const user = await getSessionUser();
  const unread = user ? await unreadNotificationCount(user.id) : 0;

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-5">
        <Link href={`/${locale}`} className="flex shrink-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-accent text-base font-black text-white shadow-lg shadow-brand/30">
            W
          </span>
          <span className="hidden text-sm font-semibold tracking-tight sm:inline">
            {dict.common.brand}
          </span>
        </Link>

        <nav className="ms-auto flex items-center gap-2 sm:gap-3">
          {user ? (
            <>
              <Link
                href={`/${locale}/feed`}
                className="hidden text-sm font-medium text-muted transition hover:text-text sm:inline"
              >
                {dict.nav.feed}
              </Link>
              <Link
                href={`/${locale}/categories`}
                className="hidden text-sm font-medium text-muted transition hover:text-text md:inline"
              >
                {dict.nav.categories}
              </Link>
              <Link
                href={`/${locale}/search`}
                className="hidden text-sm font-medium text-muted transition hover:text-text md:inline"
              >
                {dict.nav.search}
              </Link>
              <Link
                href={`/${locale}/agents`}
                className="hidden text-sm font-medium text-muted transition hover:text-text md:inline"
              >
                {dict.nav.agents}
              </Link>
              <Link
                href={`/${locale}/companies`}
                className="hidden text-sm font-medium text-muted transition hover:text-text md:inline"
              >
                {dict.nav.companies}
              </Link>
              {user.role === "admin" ? (
                <Link
                  href={`/${locale}/admin`}
                  className="hidden text-sm font-medium text-brand transition hover:opacity-80 md:inline"
                >
                  {dict.admin.nav}
                </Link>
              ) : null}

              <ButtonLink
                href={`/${locale}/new`}
                className="hidden px-3 py-1.5 text-xs sm:inline-flex"
              >
                {dict.nav.newPost}
              </ButtonLink>

              <Link
                href={`/${locale}/notifications`}
                aria-label={dict.nav.notifications}
                title={dict.nav.notifications}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-muted transition hover:text-text"
              >
                <span aria-hidden="true">◔</span>
                {unread > 0 ? (
                  <span className="absolute -end-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </Link>

              <Link
                href={`/${locale}/u/${user.username}`}
                aria-label={dict.nav.profile}
                title={dict.nav.profile}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-2 text-xs font-semibold text-muted transition hover:text-text"
              >
                {user.displayName.slice(0, 1).toUpperCase()}
              </Link>

              <Link
                href={`/${locale}/settings`}
                className="hidden text-sm font-medium text-muted transition hover:text-text lg:inline"
              >
                {dict.nav.settings}
              </Link>
              <div className="hidden lg:block">
                <SignOutButton label={dict.common.signOut} />
              </div>
            </>
          ) : (
            <>
              <Link
                href={`/${locale}/categories`}
                className="hidden text-sm font-medium text-muted transition hover:text-text sm:inline"
              >
                {dict.nav.categories}
              </Link>
              <Link
                href={`/${locale}/search`}
                className="hidden text-sm font-medium text-muted transition hover:text-text sm:inline"
              >
                {dict.nav.search}
              </Link>
              <Link
                href={`/${locale}/login`}
                className="text-sm font-medium text-muted transition hover:text-text"
              >
                {dict.nav.login}
              </Link>
              <ButtonLink
                href={`/${locale}/register`}
                className="hidden px-3.5 py-1.5 text-xs sm:inline-flex"
              >
                {dict.nav.register}
              </ButtonLink>
            </>
          )}

          <LocaleSwitcher locale={locale} label={dict.common.language} />
          <ThemeToggle label={dict.nav.toggleTheme} />
        </nav>
      </div>
    </header>
  );
}
