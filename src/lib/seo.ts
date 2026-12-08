import type { Metadata } from "next";
import { getDictionary } from "@/i18n";
import { locales, type Locale } from "@/i18n/config";
import { absoluteUrl } from "./site";

const OG_IMAGE = "/brand/watcher-logo.webp";
const OG_IMAGE_WIDTH = 1600;
const OG_IMAGE_HEIGHT = 900;

/**
 * Builds a page's metadata: unique title and description, a canonical URL,
 * hreflang alternates for en/fr/ar, and the full Open Graph / Twitter card
 * that points at the Watcher Forum brand image.
 */
export function pageMetadata({
  locale,
  path = "",
  title,
  description,
}: {
  locale: Locale;
  /** Locale-less path such as `/about`; the locale prefix is added here. */
  path?: string;
  title?: string;
  description?: string;
}): Metadata {
  const dict = getDictionary(locale);
  const resolvedTitle = title ?? `${dict.common.brand} — ${dict.common.tagline}`;
  const resolvedDescription = description ?? dict.landing.subtitle;

  const languages: Record<string, string> = {};
  for (const variant of locales) {
    languages[variant] = absoluteUrl(`/${variant}${path}`);
  }
  languages["x-default"] = absoluteUrl(`/en${path}`);

  return {
    title: resolvedTitle,
    description: resolvedDescription,
    alternates: {
      canonical: absoluteUrl(`/${locale}${path}`),
      languages,
    },
    openGraph: {
      type: "website",
      siteName: dict.common.brand,
      title: resolvedTitle,
      description: resolvedDescription,
      url: absoluteUrl(`/${locale}${path}`),
      locale,
      images: [
        {
          url: absoluteUrl(OG_IMAGE),
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          alt: dict.common.brand,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: resolvedTitle,
      description: resolvedDescription,
      images: [absoluteUrl(OG_IMAGE)],
    },
  };
}
