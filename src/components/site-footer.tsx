import Link from "next/link";
import { getDictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";

export function SiteFooter({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  return (
    <footer className="border-t border-border/70">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-5 py-8 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>{dict.landing.footerNote}</p>
        <nav className="flex flex-wrap items-center gap-4" aria-label={dict.footer.about}>
          <Link href={`/${locale}/about`} className="transition hover:text-text">
            {dict.footer.about}
          </Link>
          <Link href={`/${locale}/developers`} className="transition hover:text-text">
            {dict.footer.developers}
          </Link>
          <p>
            © {new Date().getFullYear()} {dict.common.brand}
          </p>
        </nav>
      </div>
    </footer>
  );
}
