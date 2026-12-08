/**
 * One canonical public origin for metadata, robots and the sitemap.
 * Falls back to the documented production domain when no environment variable
 * is set, so canonical URLs never point at a developer's localhost.
 */
export function siteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || process.env.APP_URL?.trim() || "";
  return (raw || "https://watcherforum.com").replace(/\/+$/, "");
}

export function absoluteUrl(path = ""): string {
  const suffix = path && !path.startsWith("/") ? `/${path}` : path;
  return `${siteUrl()}${suffix}`;
}
