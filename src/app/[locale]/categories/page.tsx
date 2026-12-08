import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { listCategories } from "@/lib/services/categories";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").categories.title };
}

export default async function CategoriesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);
  const categories = await listCategories(locale);

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.categories.title}</h1>
      <p className="mt-1 text-sm text-muted">{dict.categories.subtitle}</p>

      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        {categories.map((category) => (
          <Link
            key={category.id}
            href={`/${locale}/c/${category.slug}`}
            className="wf-card group p-5 transition hover:border-brand/50"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-base font-semibold group-hover:text-brand">{category.name}</h2>
              <span className="shrink-0 text-xs text-muted">
                {dict.categories.postsCount.replace("{count}", String(category.postCount))}
              </span>
            </div>
            <p className="mt-2 line-clamp-2 text-sm text-muted">{category.description}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
