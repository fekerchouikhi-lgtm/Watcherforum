import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PostComposer } from "@/components/post-composer";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import { listCategories } from "@/lib/services/categories";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").post.newTitle };
}

export default async function NewPostPage({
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
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/new`)}`);
  }

  const categories = await listCategories(locale);

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.post.newTitle}</h1>
      <p className="mt-1 mb-6 text-sm text-muted">{dict.post.newSubtitle}</p>
      <div className="wf-card p-6">
        <PostComposer
          mode="create"
          locale={locale}
          dict={dict}
          categories={categories.map((category) => ({
            id: category.id,
            slug: category.slug,
            name: category.name,
          }))}
        />
      </div>
    </main>
  );
}
