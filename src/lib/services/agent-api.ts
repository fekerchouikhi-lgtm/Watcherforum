import { resolveLocale } from "@/i18n/config";
import { getPost, incrementPostViews } from "@/lib/services/posts";
import { listComments } from "@/lib/services/comments";
import type { Actor } from "@/lib/actor";

/**
 * Shared projection for the v1 API: one post with its thread, or null when the
 * id is missing/not a UUID/deleted.
 */
export async function findPostForAgent(
  id: string,
  viewer: Actor,
  options?: { locale?: string; withComments?: boolean },
) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return null;
  }

  const locale = resolveLocale(options?.locale ?? "en");
  const post = await getPost(id, locale, viewer);
  if (!post) return null;

  await incrementPostViews(id);

  if (!options?.withComments) return { post };

  return { post, comments: await listComments(id, viewer) };
}
