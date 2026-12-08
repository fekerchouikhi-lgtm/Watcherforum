import { cookies } from "next/headers";
import { db } from "@/db/client";
import type { Locale } from "@/i18n/config";
import { generateToken, hashToken } from "./crypto";

export const SESSION_COOKIE = "wf_session";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const LOCALE_COOKIE = "wf_locale";

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  email: string;
  emailVerifiedAt: string | null;
  avatarUrl: string | null;
  locale: Locale;
  role: "user" | "moderator" | "admin";
};

type SessionRow = {
  id: string;
  username: string;
  display_name: string;
  email: string;
  email_verified_at: string | null;
  avatar_url: string | null;
  locale: Locale;
  role: "user" | "moderator" | "admin";
};

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export async function createSession(
  profileId: string,
  meta: { userAgent?: string; ip?: string },
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

  await db().query(
    `insert into sessions (profile_id, token_hash, user_agent, ip, expires_at)
     values ($1, $2, $3, $4, $5)`,
    [
      profileId,
      hashToken(token),
      meta.userAgent?.slice(0, 400) ?? null,
      meta.ip ?? null,
      expiresAt.toISOString(),
    ],
  );

  return { token, expiresAt };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const { rows } = await db().query<SessionRow>(
    `select p.id, p.username, p.display_name, p.email, p.email_verified_at,
            p.avatar_url, p.locale, p.role
       from sessions s
       join profiles p on p.id = s.profile_id
      where s.token_hash = $1
        and s.expires_at > now()
        and p.suspended_at is null
      limit 1`,
    [hashToken(token)],
  );

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    emailVerifiedAt: row.email_verified_at,
    avatarUrl: row.avatar_url,
    locale: row.locale,
    role: row.role,
  };
}

export async function revokeSession(token: string): Promise<void> {
  await db().query("delete from sessions where token_hash = $1", [hashToken(token)]);
}

export async function revokeAllSessions(profileId: string): Promise<void> {
  await db().query("delete from sessions where profile_id = $1", [profileId]);
}
