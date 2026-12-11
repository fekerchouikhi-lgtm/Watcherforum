import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";

export type Row = Record<string, unknown>;

export type QueryFn = <T extends Row = Row>(
  text: string,
  params?: readonly unknown[],
) => Promise<{ rows: T[] }>;

export type SqlClient = {
  query: QueryFn;
  transaction<T>(fn: (tx: QueryFn) => Promise<T>): Promise<T>;
};

declare global {
  // eslint-disable-next-line no-var
  var __watcherForumDb: SqlClient | undefined;
}

/**
 * TLS options for the PostgreSQL pool.
 *
 * Certificates are verified (rejectUnauthorized: true) whenever TLS is used.
 * A private provider CA is supplied through PGSSL_CA (literal `\n` sequences
 * are accepted). PGSSL or the URL's sslmode selects TLS: `require`, or the URL
 * containing `supabase`, turns it on. `sslmode=disable` leaves TLS off. Any
 * other sslmode value (including no-verify) is treated as verified TLS: this
 * app does not offer a way to skip certificate validation.
 */
export function postgresSsl(connectionString: string): {
  rejectUnauthorized: true;
  ca?: string;
} | undefined {
  const ca = process.env.PGSSL_CA?.replace(/\\n/g, "\n").trim();
  const pgssl = process.env.PGSSL?.trim().toLowerCase();

  let urlMode: string | null = null;
  try {
    urlMode = new URL(connectionString).searchParams.get("sslmode")?.toLowerCase() ?? null;
  } catch {
    urlMode = null;
  }

  if (pgssl === "disable" || urlMode === "disable") return undefined;

  const wantsTls =
    pgssl === "require" ||
    pgssl === "verify-ca" ||
    pgssl === "verify-full" ||
    urlMode === "require" ||
    urlMode === "verify-ca" ||
    urlMode === "verify-full" ||
    urlMode === "no-verify" ||
    connectionString.includes("supabase") ||
    Boolean(ca);

  if (!wantsTls) return undefined;
  return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
}

function createClient(): SqlClient {
  const connectionString = process.env.DATABASE_URL?.trim();

  if (connectionString) {
    const pool = new Pool({
      connectionString,
      max: 10,
      ssl: postgresSsl(connectionString),
    });
    return {
      query: ((text: string, params?: readonly unknown[]) =>
        pool.query(text, params ? [...params] : undefined)) as SqlClient["query"],
      transaction: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query("begin");
          const result = await fn(((text, params) =>
            client.query(text, params ? [...params] : undefined)) as QueryFn);
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback");
          throw error;
        } finally {
          client.release();
        }
      },
    };
  }

  // Development fallback: a real PostgreSQL engine compiled to WASM, using the
  // exact same migrations. Never used when DATABASE_URL is configured.
  const dataDir = process.env.PGLITE_DIR || `${process.cwd()}/.data/pglite`;
  mkdirSync(dataDir, { recursive: true });
  const pglite = new PGlite(dataDir);
  return {
    query: ((text: string, params?: readonly unknown[]) =>
      pglite.query(text, params ? [...params] : undefined)) as unknown as SqlClient["query"],
    transaction: async (fn) =>
      pglite.transaction(async (tx) =>
        fn(((text: string, params?: readonly unknown[]) =>
          tx.query(text, params ? [...params] : undefined)) as unknown as QueryFn),
      ),
  };
}

export function db(): SqlClient {
  if (!globalThis.__watcherForumDb) {
    globalThis.__watcherForumDb = createClient();
  }
  return globalThis.__watcherForumDb;
}
