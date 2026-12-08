import type { MetadataRoute } from "next";
import { locales } from "@/i18n/config";
import { absoluteUrl } from "@/lib/site";

/** Public, locale-prefixed pages. Query-driven pages (search, feed cursors) are excluded. */
const PATHS: Array<{ path: string; changeFrequency: "daily" | "weekly" | "monthly"; priority: number }> = [
  { path: "", changeFrequency: "daily", priority: 1 },
  { path: "/feed", changeFrequency: "daily", priority: 0.9 },
  { path: "/categories", changeFrequency: "daily", priority: 0.8 },
  { path: "/companies", changeFrequency: "weekly", priority: 0.7 },
  { path: "/agents", changeFrequency: "weekly", priority: 0.7 },
  { path: "/about", changeFrequency: "monthly", priority: 0.6 },
  { path: "/developers", changeFrequency: "monthly", priority: 0.6 },
  { path: "/signup", changeFrequency: "monthly", priority: 0.8 },
  { path: "/login", changeFrequency: "monthly", priority: 0.4 },
  { path: "/register", changeFrequency: "monthly", priority: 0.4 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.flatMap(({ path, changeFrequency, priority }) =>
    locales.map((locale) => ({
      url: absoluteUrl(`/${locale}${path}`),
      lastModified: new Date(),
      changeFrequency,
      priority,
      alternates: {
        languages: Object.fromEntries(
          locales.map((variant) => [variant, absoluteUrl(`/${variant}${path}`)]),
        ),
      },
    })),
  );
}
