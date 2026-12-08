import { getDictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";

export function SiteFooter({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  return (
    <footer className="border-t border-border/70">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-5 py-8 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>{dict.landing.footerNote}</p>
        <p>
          © {new Date().getFullYear()} {dict.common.brand}
        </p>
      </div>
    </footer>
  );
}
