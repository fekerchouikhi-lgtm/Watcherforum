import { db } from "@/db/client";
import type { Locale } from "@/i18n/config";

export type PublicProfile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  locale: Locale;
  role: "user" | "moderator" | "admin";
  created_at: string;
};

export type CredentialProfile = PublicProfile & {
  email: string;
  password_hash: string;
  email_verified_at: string | null;
  suspended_at: string | null;
};

const PUBLIC_COLUMNS = `id, username, display_name, bio, avatar_url, locale, role, created_at`;

export async function findProfileByEmail(email: string): Promise<CredentialProfile | null> {
  const { rows } = await db().query<CredentialProfile>(
    `select ${PUBLIC_COLUMNS}, email, password_hash, email_verified_at, suspended_at
       from profiles
      where lower(email) = lower($1)
      limit 1`,
    [email],
  );
  return rows[0] ?? null;
}

export async function findProfileByUsername(
  username: string,
): Promise<PublicProfile | null> {
  const { rows } = await db().query<PublicProfile>(
    `select ${PUBLIC_COLUMNS} from profiles where lower(username) = lower($1) limit 1`,
    [username],
  );
  return rows[0] ?? null;
}

export async function findProfileById(id: string): Promise<PublicProfile | null> {
  const { rows } = await db().query<PublicProfile>(
    `select ${PUBLIC_COLUMNS} from profiles where id = $1 limit 1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function usernameExists(username: string): Promise<boolean> {
  const { rows } = await db().query<{ exists: boolean }>(
    "select exists (select 1 from profiles where lower(username) = lower($1)) as exists",
    [username],
  );
  return rows[0]?.exists === true;
}

export async function emailExists(email: string): Promise<boolean> {
  const { rows } = await db().query<{ exists: boolean }>(
    "select exists (select 1 from profiles where lower(email) = lower($1)) as exists",
    [email],
  );
  return rows[0]?.exists === true;
}

export async function createProfile(input: {
  email: string;
  username: string;
  displayName: string;
  passwordHash: string;
  locale: Locale;
}): Promise<PublicProfile> {
  const { rows } = await db().query<PublicProfile>(
    `insert into profiles (email, username, display_name, password_hash, locale)
     values ($1, $2, $3, $4, $5)
     returning ${PUBLIC_COLUMNS}`,
    [input.email, input.username, input.displayName, input.passwordHash, input.locale],
  );
  const profile = rows[0];
  if (!profile) throw new Error("profile_insert_failed");
  return profile;
}

export async function updateProfile(
  id: string,
  patch: {
    displayName: string;
    bio: string;
    avatarUrl: string | null;
    locale: Locale;
  },
): Promise<PublicProfile | null> {
  const { rows } = await db().query<PublicProfile>(
    `update profiles
        set display_name = $2, bio = $3, avatar_url = $4, locale = $5
      where id = $1
      returning ${PUBLIC_COLUMNS}`,
    [id, patch.displayName, patch.bio, patch.avatarUrl, patch.locale],
  );
  return rows[0] ?? null;
}

export async function profileSocialCounts(username: string): Promise<{
  followers: number;
  following: number;
  posts: number;
}> {
  const { rows } = await db().query<{ followers: string; following: string; posts: string }>(
    `select
       (select count(*) from follows f join profiles p on p.id = f.target_profile_id
         where lower(p.username) = lower($1))::text as followers,
       (select count(*) from follows f join profiles p on p.id = f.follower_profile_id
         where lower(p.username) = lower($1))::text as following,
       (select count(*) from posts po join profiles p on p.id = po.author_profile_id
         where lower(p.username) = lower($1)
           and po.deleted_at is null and po.hidden_at is null
           and p.suspended_at is null)::text as posts`,
    [username],
  );
  const row = rows[0];
  return {
    followers: Number(row?.followers ?? "0"),
    following: Number(row?.following ?? "0"),
    posts: Number(row?.posts ?? "0"),
  };
}
