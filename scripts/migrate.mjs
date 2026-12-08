import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const migrationsDir = path.join(process.cwd(), "db", "migrations");

async function main() {
  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const databaseUrl = process.env.DATABASE_URL?.trim();
  const pgClient = databaseUrl
    ? await (async () => {
        const pg = (await import("pg")).default;
        const client = new pg.Client({
          connectionString: databaseUrl,
          ssl:
            process.env.PGSSL === "require" || databaseUrl.includes("supabase")
              ? { rejectUnauthorized: false }
              : undefined,
        });
        await client.connect();
        return client;
      })()
    : null;

  const pgliteClient = pgClient
    ? null
    : await (async () => {
        const { PGlite } = await import("@electric-sql/pglite");
        const dataDir = process.env.PGLITE_DIR || path.join(process.cwd(), ".data", "pglite");
        await mkdir(dataDir, { recursive: true });
        return new PGlite(dataDir);
      })();

  const query = async (sql, params = []) =>
    pgClient
      ? (await pgClient.query(sql, params)).rows
      : (await pgliteClient.query(sql, params)).rows;

  const exec = async (sql) => {
    if (pgClient) await pgClient.query(sql);
    else await pgliteClient.exec(sql);
  };

  await exec(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );

  const applied = new Set(
    (await query("select name from schema_migrations")).map((row) => row.name),
  );

  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await exec("begin");
    try {
      await exec(sql);
      await query("insert into schema_migrations (name) values ($1)", [file]);
      await exec("commit");
      console.log(`applied ${file}`);
      count += 1;
    } catch (error) {
      await exec("rollback");
      throw new Error(`migration ${file} failed: ${error.message}`, { cause: error });
    }
  }

  const target = pgClient
    ? `PostgreSQL (${new URL(databaseUrl).host})`
    : "embedded PostgreSQL-compatible database (.data/pglite)";
  console.log(
    count === 0
      ? `Database up to date — ${target}`
      : `Applied ${count} migration(s) — ${target}`,
  );

  if (pgClient) await pgClient.end();
  else await pgliteClient.close();

  ensureBootstrapToken();
}

/**
 * The first platform admin is created with POST /api/admin/bootstrap. In
 * production that secret comes from PLATFORM_BOOTSTRAP_TOKEN; for local
 * development it is written once to .data/bootstrap-token.
 */
function ensureBootstrapToken() {
  if (process.env.PLATFORM_BOOTSTRAP_TOKEN?.trim()) return;

  const file =
    process.env.PLATFORM_BOOTSTRAP_TOKEN_FILE?.trim() ||
    path.join(process.cwd(), ".data", "bootstrap-token");
  if (existsSync(file)) return;

  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${randomBytes(32).toString("base64url")}\n`, { mode: 0o600 });
  console.log(`Wrote a platform admin bootstrap token to ${path.relative(process.cwd(), file)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
