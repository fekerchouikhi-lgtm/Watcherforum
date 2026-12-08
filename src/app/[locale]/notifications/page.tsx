import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { NotificationActions } from "@/components/notification-actions";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import {
  listNotifications,
  unreadNotificationCount,
} from "@/lib/services/notifications";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").notifications.title };
}

export default async function NotificationsPage({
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
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/notifications`)}`);
  }

  const [items, unread] = await Promise.all([
    listNotifications(user.id),
    unreadNotificationCount(user.id),
  ]);

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{dict.notifications.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {unread > 0
              ? dict.notifications.unread.replace("{count}", String(unread))
              : dict.notifications.subtitle}
          </p>
        </div>
        {unread > 0 ? <NotificationActions dict={dict} /> : null}
      </div>

      <ul className="mt-7 space-y-2">
        {items.length === 0 ? (
          <li className="wf-card p-6 text-sm text-muted">{dict.notifications.empty}</li>
        ) : (
          items.map((item) => {
            const actor = item.actorName ?? dict.common.brand;
            const message = dict.notifications.types[item.type];
            const href = item.postId ? `/${locale}/p/${item.postId}` : null;

            return (
              <li
                key={item.id}
                className={
                  item.readAt
                    ? "wf-card flex flex-wrap items-center gap-2 p-4 text-sm"
                    : "wf-card flex flex-wrap items-center gap-2 border-brand/40 p-4 text-sm"
                }
              >
                {!item.readAt ? (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-brand"
                  />
                ) : null}
                <span className="font-semibold">{actor}</span>
                <span className="text-muted">{message}</span>
                {href ? (
                  <Link href={href} className="wf-link">
                    {dict.notifications.viewPost}
                  </Link>
                ) : null}
                <span className="ms-auto text-xs text-muted">
                  {formatDateTime(item.createdAt, locale)}
                </span>
              </li>
            );
          })
        )}
      </ul>
    </main>
  );
}
