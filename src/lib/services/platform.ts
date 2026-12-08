import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { db } from "@/db/client";

export type BootstrapResult =
  | { profileId: string }
  | { error: "closed" | "forbidden" | "unavailable" };

/**
 * The bootstrap secret promotes the first caller to platform admin. Operators
 * set PLATFORM_BOOTSTRAP_TOKEN in production; in local development the
 * migration script writes a random token to .data/bootstrap-token.
 */
function configuredToken(): string | null {
  const fromEnv = process.env.PLATFORM_BOOTSTRAP_TOKEN?.trim();
  if (fromEnv) return fromEnv;

  const file =
    process.env.PLATFORM_BOOTSTRAP_TOKEN_FILE?.trim() ||
    path.join(process.cwd(), ".data", "bootstrap-token");

  try {
    const value = readFileSync(file, "utf8").trim();
    return value || null;
  } catch {
    return null;
  }
}

function sameSecret(given: string, expected: string): boolean {
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function adminCount(): Promise<number> {
  const { rows } = await db().query<{ count: number }>(
    `select count(*)::int as count from profiles where role = 'admin'`,
  );
  return Number(rows[0]?.count ?? 0);
}

/**
 * Grants the platform admin role. In production the token is single-use: the
 * update is refused as soon as any administrator exists, so a leaked secret
 * cannot be replayed. Local development keeps the token usable so the Phase 4
 * acceptance suite can be rerun against the same database.
 */
export async function bootstrapPlatformAdmin(input: {
  profileId: string;
  token: string;
}): Promise<BootstrapResult> {
  const expected = configuredToken();
  if (!expected) return { error: "unavailable" };
  if (!sameSecret(input.token, expected)) return { error: "forbidden" };

  if (process.env.NODE_ENV === "production") {
    const { rows } = await db().query<{ id: string }>(
      `update profiles p
          set role = 'admin'
        where p.id = $1::uuid
          and p.suspended_at is null
          and not exists (select 1 from profiles a where a.role = 'admin')
        returning p.id`,
      [input.profileId],
    );
    if (rows[0]) return { profileId: rows[0].id };

    return { error: (await adminCount()) > 0 ? "closed" : "forbidden" };
  }

  const { rows } = await db().query<{ id: string }>(
    `update profiles
        set role = 'admin'
      where id = $1::uuid and suspended_at is null
      returning id`,
    [input.profileId],
  );
  return rows[0] ? { profileId: rows[0].id } : { error: "forbidden" };
}
