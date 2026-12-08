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

function createClient(): SqlClient {
  const connectionString = process.env.DATABASE_URL?.trim();

  if (connectionString) {
    const pool = new Pool({
      connectionString,
      max: 10,
      ssl:
        process.env.PGSSL === "require" || connectionString.includes("supabase")
          ? { rejectUnauthorized: false }
          : undefined,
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
