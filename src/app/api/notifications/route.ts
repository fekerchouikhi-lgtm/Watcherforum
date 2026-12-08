import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { apiError, apiOk, guardMutation, readJson } from "@/lib/http";
import {
  listNotifications,
  markNotificationsRead,
  unreadNotificationCount,
} from "@/lib/services/notifications";
import { markNotificationsSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to do that.");

  const [items, unread] = await Promise.all([
    listNotifications(user.id),
    unreadNotificationCount(user.id),
  ]);

  return apiOk({ notifications: items, unread });
}

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in to do that.");

  const parsed = markNotificationsSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid request.");
  }

  const updated = await markNotificationsRead(user.id, parsed.data.ids);
  const unread = await unreadNotificationCount(user.id);
  return apiOk({ updated, unread });
}
