import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PostComposer } from "@/components/post-composer";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/http";
import { listCategories } from "@/lib/services/categories";
import { getPostForEdit } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").post.editTitle };
}

export default async function EditPostPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale: raw, id } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  if (!isUuid(id)) notFound();

  const user = await getSessionUser();
  if (!user) {
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/p/${id}/edit`)}`);
  }

  const [post, categories] = await Promise.all([
    getPostForEdit(id, user.id),
    listCategories(locale),
  ]);
  if (!post) notFound();

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.post.editTitle}</h1>
      <p className="mt-1 mb-6 text-sm text-muted">{dict.post.editSubtitle}</p>
      <div className="wf-card p-6">
        <PostComposer
          mode="edit"
          locale={locale}
          dict={dict}
          initial={post}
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
