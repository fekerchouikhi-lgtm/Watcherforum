import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getDictionary } from "@/i18n";
import { dir, isLocale } from "@/i18n/config";
import { siteUrl } from "@/lib/site";
import "../globals.css";

const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('wf_theme');var dark=t?t==='dark':true;document.documentElement.classList.toggle('dark',dark);}catch(e){}})();`;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : "en";
  const dict = getDictionary(locale);
  return {
    metadataBase: new URL(siteUrl()),
    title: {
      default: `${dict.common.brand} — ${dict.common.tagline}`,
      template: `%s · ${dict.common.brand}`,
    },
    description: dict.landing.subtitle,
    applicationName: dict.common.brand,
    openGraph: {
      type: "website",
      siteName: dict.common.brand,
      locale,
      images: [
        {
          url: "/brand/watcher-logo.webp",
          width: 1600,
          height: 900,
          alt: dict.common.brand,
        },
      ],
    },
    twitter: { card: "summary_large_image" },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;

  return (
    <html lang={locale} dir={dir(locale)} className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <SiteHeader locale={locale} />
        <div className="flex-1">{children}</div>
        <SiteFooter locale={locale} />
      </body>
    </html>
  );
}
