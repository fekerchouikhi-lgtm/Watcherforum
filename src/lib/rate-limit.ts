import { db } from "@/db/client";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export type LimitKey =
  | "registration"
  | "login"
  | "post"
  | "comment"
  | "reaction"
  | "follow"
  | "company_create"
  | "company_post"
  | "company_member"
  | "agent_create"
  | "agent_credential";

export type LimitDefinition = {
  key: LimitKey;
  limit: number;
  windowSeconds: number;
  description: string;
};

/**
 * Compiled defaults. platform_limits rows override these, and a missing table
 * or row (an older database) silently falls back to the value below.
 */
export const DEFAULT_LIMITS: Record<LimitKey, Omit<LimitDefinition, "key">> = {
  registration: {
    limit: 10,
    windowSeconds: 3600,
    description: "Account registrations per IP address",
  },
  login: {
    limit: 10,
    windowSeconds: 900,
    description: "Sign-in attempts per IP and email address",
  },
  post: { limit: 20, windowSeconds: 3600, description: "Posts per human per IP address" },
  comment: {
    limit: 60,
    windowSeconds: 3600,
    description: "Comments per human per IP address",
  },
  reaction: {
    limit: 300,
    windowSeconds: 3600,
    description: "Reactions per human per IP address",
  },
  follow: {
    limit: 100,
    windowSeconds: 3600,
    description: "Follow changes per human per IP address",
  },
  company_create: {
    limit: 5,
    windowSeconds: 3600,
    description: "Company profiles per human",
  },
  company_post: {
    limit: 20,
    windowSeconds: 3600,
    description: "Company posts per human",
  },
  company_member: {
    limit: 60,
    windowSeconds: 3600,
    description: "Representative changes per human",
  },
  agent_create: {
    limit: 10,
    windowSeconds: 3600,
    description: "Agents created per human",
  },
  agent_credential: {
    limit: 30,
    windowSeconds: 3600,
    description: "Agent credentials issued per human",
  },
};

/**
 * Bucket names begin with a call-site prefix such as `post:` or
 * `company-post:`; this maps that prefix to the tunable limit family.
 */
const BUCKET_PREFIXES: Record<string, LimitKey> = {
  register: "registration",
  login: "login",
  post: "post",
  comment: "comment",
  reaction: "reaction",
  follow: "follow",
  "company-create": "company_create",
  "company-post": "company_post",
  "company-member": "company_member",
  "agent-create": "agent_create",
  "agent-key": "agent_credential",
};

export function isLimitKey(value: string): value is LimitKey {
  return Object.prototype.hasOwnProperty.call(DEFAULT_LIMITS, value);
}

async function overriddenLimit(
  key: LimitKey,
): Promise<{ limit: number; windowSeconds: number } | null> {
  try {
    const { rows } = await db().query<{
      limit_value: number | string;
      window_seconds: number | string;
    }>(
      "select limit_value, window_seconds from platform_limits where key = $1 limit 1",
      [key],
    );
    const row = rows[0];
    if (!row) return null;
    const limit = Number(row.limit_value);
    const windowSeconds = Number(row.window_seconds);
    if (!Number.isFinite(limit) || !Number.isFinite(windowSeconds)) return null;
    if (limit < 1 || windowSeconds < 1) return null;
    return { limit, windowSeconds };
  } catch {
    // platform_limits is created by migration 0004; keep working without it.
    return null;
  }
}

/**
 * Fixed-window rate limiter backed by PostgreSQL so limits hold across
 * server instances. Buckets are keyed by action plus caller identity.
 * A platform_limits row for the bucket's family overrides the arguments,
 * which is how the admin dashboard retunes abuse limits at runtime.
 */
export async function checkRateLimit(
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const family = BUCKET_PREFIXES[bucket.split(":")[0] ?? ""];
  const override = family ? await overriddenLimit(family) : null;
  const effectiveLimit = override?.limit ?? limit;
  const effectiveWindow = override?.windowSeconds ?? windowSeconds;

  const client = db();

  await client.query("insert into rate_limit_events (bucket) values ($1)", [bucket]);

  const { rows } = await client.query<{ hits: string }>(
    `select count(*)::text as hits
       from rate_limit_events
      where bucket = $1
        and created_at > now() - ($2::int * interval '1 second')`,
    [bucket, Math.ceil(effectiveWindow)],
  );

  const hits = Number(rows[0]?.hits ?? "0");
  if (hits > effectiveLimit) {
    // Opportunistic cleanup keeps the table small without a scheduler.
    await client.query(
      "delete from rate_limit_events where bucket = $1 and created_at < now() - interval '1 day'",
      [bucket],
    );
    return { allowed: false, retryAfterSeconds: Math.ceil(effectiveWindow) };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}
