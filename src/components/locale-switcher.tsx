"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { localeNames, locales, type Locale } from "@/i18n/config";

export function LocaleSwitcher({
  locale,
  label,
}: {
  locale: Locale;
  label: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    document.cookie = `wf_locale=${next}; path=/; max-age=31536000; samesite=lax`;
    const rest = pathname.replace(/^\/(en|fr|ar)(?=\/|$)/, "");
    startTransition(() => {
      router.push(`/${next}${rest || ""}`);
      router.refresh();
    });
  }

  return (
    <select
      aria-label={label}
      value={locale}
      disabled={pending}
      onChange={(event) => change(event.target.value)}
      className="h-9 rounded-lg border border-border bg-surface px-2 text-xs font-medium text-muted outline-none transition hover:text-text focus:border-brand"
    >
      {locales.map((code) => (
        <option key={code} value={code}>
          {localeNames[code]}
        </option>
      ))}
    </select>
  );
}
