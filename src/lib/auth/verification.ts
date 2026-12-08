import { db } from "@/db/client";
import type { Locale } from "@/i18n/config";
import { generateToken, hashToken } from "./crypto";

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

export async function issueVerificationToken(profileId: string): Promise<string> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);
  await db().query(
    `insert into email_verification_tokens (profile_id, token_hash, expires_at)
     values ($1, $2, $3)`,
    [profileId, hashToken(token), expiresAt.toISOString()],
  );
  return token;
}

export async function consumeVerificationToken(
  token: string,
): Promise<{ profileId: string; locale: Locale } | null> {
  const client = db();
  const { rows } = await client.query<{ id: string; profile_id: string; locale: Locale }>(
    `select t.id, t.profile_id, p.locale
       from email_verification_tokens t
       join profiles p on p.id = t.profile_id
      where t.token_hash = $1
        and t.used_at is null
        and t.expires_at > now()
      limit 1`,
    [hashToken(token)],
  );

  const record = rows[0];
  if (!record) return null;

  await client.query(
    "update email_verification_tokens set used_at = now() where id = $1",
    [record.id],
  );
  await client.query(
    "update profiles set email_verified_at = now() where id = $1 and email_verified_at is null",
    [record.profile_id],
  );

  return { profileId: record.profile_id, locale: record.locale };
}

export function verificationUrl(token: string, origin: string): string {
  const base = process.env.APP_URL?.trim() || origin;
  return `${base.replace(/\/$/, "")}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
}
