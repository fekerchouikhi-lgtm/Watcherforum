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

// Runtime require is used on purpose: it keeps @opennextjs/cloudflare, pg's
// Client and node:fs out of the static import graph where that matters, and it
// lets the same source run on Node and on Workers.
declare function require(name: string): any;

type CloudflareEnv = {
  HYPERDRIVE?: { connectionString: string };
};

function cloudflareContext(): { env: CloudflareEnv; ctx: any } | null {
  try {
    const mod = require("@opennextjs/" + "cloudflare");
    const context = mod.getCloudflareContext();
    return { env: context.env as CloudflareEnv, ctx: context.ctx };
  } catch {
    return null;
  }
}

/**
 * TLS options for the PostgreSQL pool (Node path only).
 *
 * Certificates are verified (rejectUnauthorized: true) whenever TLS is used.
 * A private provider CA is supplied through PGSSL_CA (literal `\n` sequences are
 * accepted) or PGSSL_CA_FILE (path to a PEM file, for Windows shells that cannot
 * pass multi-line values). PGSSL or the URL's sslmode selects TLS.
 */
export function postgresSsl(connectionString: string): {
  rejectUnauthorized: true;
  ca?: string;
} | undefined {
  let ca = process.env.PGSSL_CA?.replace(/\\n/g, "\n").trim();

  if (!ca) {
    const caFile = process.env.PGSSL_CA_FILE?.trim();
    if (caFile) {
      try {
        const fs = require("node:" + "fs");
        ca = String(fs.readFileSync(caFile, "utf8")).replace(/\\n/g, "\n").trim();
      } catch {
        ca = undefined;
      }
    }
  }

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

function createHyperdriveClient(connectionString: string, ctx: any): SqlClient {
  // Hyperdrive terminates TLS to the database; the Worker connects to Hyperdrive
  // over a plain connection, so the app's TLS logic is deliberately not applied.
  const { Client } = require("pg");
  const client = new Client({ connectionString, ssl: false });

  let connected: Promise<void> | null = null;
  const ensure = (): Promise<void> => {
    if (!connected) connected = client.connect();
    return connected!;
  };

  const queryFn = async (text: string, params?: readonly unknown[]) => {
    await ensure();
    const result = await client.query(text, params ? [...params] : undefined);
    return { rows: result.rows };
  };

  const transaction: SqlClient["transaction"] = async (fn) => {
    await ensure();
    await client.query("begin");
    try {
      const txQuery = async (text: string, params?: readonly unknown[]) => {
        const result = await client.query(text, params ? [...params] : undefined);
        return { rows: result.rows };
      };
      const value = await fn(txQuery);
      await client.query("commit");
      return value;
    } catch (error) {
      try {
        await client.query("rollback");
      } catch {
        // ignore rollback errors
      }
      throw error;
    }
  };

  // Close the client when the request ends. waitUntil keeps the Worker alive
  // until the promise settles, so the socket is not dropped mid-flight.
  const closer = () => {
    client.end().catch(() => {});
  };
  if (ctx && typeof ctx.waitUntil === "function") {
    try {
      ctx.waitUntil(closer());
    } catch {
      // fall through to after()
      scheduleAfter(closer);
    }
  } else {
    scheduleAfter(closer);
  }

  return { query: queryFn as SqlClient["query"], transaction };
}

function scheduleAfter(task: () => void): void {
  try {
    const { after } = require("next/" + "server");
    after(task);
  } catch {
    // Neither waitUntil nor after is available (e.g. build time): leave the
    // client to be collected; this path is not used for real requests.
  }
}

function createNodeClient(): SqlClient {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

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

function createPgliteClient(): SqlClient {
  const dataDir = process.env.PGLITE_DIR || `${process.cwd()}/.data/pglite`;

  // Dynamic require keeps @electric-sql/pglite and node:fs out of the Worker
  // bundle: this branch only runs in local development without DATABASE_URL.
  const fs = require("node:" + "fs");
  fs.mkdirSync(dataDir, { recursive: true });

  const pgliteModule = require("@electric-sql/" + "pglite");
  const PGlite = pgliteModule.PGlite ?? pgliteModule.default?.PGlite;
  const pglite = new PGlite(dataDir);

  return {
    query: ((text: string, params?: readonly unknown[]) =>
      pglite.query(text, params ? [...params] : undefined)) as unknown as SqlClient["query"],
    transaction: async (fn) =>
      pglite.transaction(async (tx: any) =>
        fn(((text: string, params?: readonly unknown[]) =>
          tx.query(text, params ? [...params] : undefined)) as unknown as QueryFn),
      ),
  };
}

export function db(): SqlClient {
  // Worker path: one pg Client per request, cached on the request context,
  // never on the global. Hyperdrive owns the connection pool and TLS.
  const cf = cloudflareContext();
  const hyperdriveUrl = cf?.env?.HYPERDRIVE?.connectionString?.trim();
  if (hyperdriveUrl) {
    if (cf?.ctx) {
      const cached = cf.ctx.__watcherForumDb;
      if (cached) return cached as SqlClient;
      const client = createHyperdriveClient(hyperdriveUrl, cf.ctx);
      cf.ctx.__watcherForumDb = client;
      return client;
    }
    return createHyperdriveClient(hyperdriveUrl, null);
  }

  // Node path: reuse one pool per process (existing behaviour).
  if (globalThis.__watcherForumDb) return globalThis.__watcherForumDb;

  const connectionString = process.env.DATABASE_URL?.trim();
  const client = connectionString ? createNodeClient() : createPgliteClient();
  globalThis.__watcherForumDb = client;
  return client;
}
