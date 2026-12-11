/**
 * Security acceptance checks (Tasks 1–5) against a running server.
 * Usage: TRUSTED_IP_HEADER=x-forwarded-for node scripts/smoke-security.mjs
 * BASE_URL overrides http://127.0.0.1:3000.
 *
 * The database part builds a throw-away PGlite database in the system temp
 * folder, applies migrations 0001–0005, grants everything to `anon` and
 * `authenticated` (the vulnerable Supabase shape), shows that anon can read
 * profiles, then applies 0007 and shows that it cannot. Nothing here touches a
 * configured production database.
 */
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const BOOTSTRAP_TOKEN_PATH =
  process.env.PLATFORM_BOOTSTRAP_TOKEN_FILE?.trim() ||
  path.join(process.cwd(), ".data", "bootstrap-token");

let passed = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  ok    ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function bootstrapToken() {
  const fromEnv = process.env.PLATFORM_BOOTSTRAP_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  return readFileSync(BOOTSTRAP_TOKEN_PATH, "utf8").trim();
}

let runIp = "192.0.2.10";

async function jsonFetch(pathname, { method = "GET", body, cookie, headers = {} } = {}) {
  const response = await fetch(`${BASE}${pathname}`, {
    method,
    headers: {
      "x-forwarded-for": runIp,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

function sessionCookieFrom(response) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  const session = cookies.find((value) => value.startsWith("wf_session="));
  return session ? session.split(";")[0] : null;
}

async function createUser(tag, stamp, domain = "watcherforum.test") {
  const email = `sec-${tag}-${stamp}@${domain}`;
  const username = `sec${tag}${stamp}`.slice(0, 30).toLowerCase();
  const password = "Watcher-Security-Pass-1";

  const registration = await jsonFetch("/api/auth/register", {
    method: "POST",
    body: {
      email,
      username,
      displayName: `Security ${tag.toUpperCase()}`,
      password,
      locale: "en",
    },
  });
  if (registration.response.status !== 201) {
    throw new Error(`registration failed for ${tag}: ${registration.response.status}`);
  }

  const link = new URL(registration.data.devVerificationUrl);
  const verify = await fetch(new URL(`${link.pathname}${link.search}`, BASE), {
    headers: { "x-forwarded-for": runIp },
    redirect: "manual",
  });
  if (verify.status !== 303) {
    throw new Error(`verification failed for ${tag}: status ${verify.status}`);
  }

  const login = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: { email, password },
  });
  const cookie = sessionCookieFrom(login.response);
  if (!cookie) throw new Error(`login failed for ${tag}: ${login.response.status}`);

  return { id: registration.data.user.id, email, username, password, cookie };
}

async function relogin(user) {
  const login = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: { email: user.email, password: user.password },
  });
  const cookie = sessionCookieFrom(login.response);
  if (!cookie) throw new Error(`re-login failed for ${user.username}: ${login.response.status}`);
  user.cookie = cookie;
  return user;
}

async function makeAdmin(user) {
  const result = await jsonFetch("/api/admin/bootstrap", {
    method: "POST",
    cookie: user.cookie,
    body: { token: bootstrapToken() },
  });
  if (result.response.status !== 200) {
    throw new Error(`admin bootstrap failed: ${result.response.status}`);
  }
  return user;
}

async function createCompany(owner, stamp, tag, websiteDomain) {
  const slug = `sec${tag}${stamp}`.slice(0, 40).toLowerCase();
  const created = await jsonFetch("/api/companies", {
    method: "POST",
    cookie: owner.cookie,
    body: {
      slug,
      name: `Security Company ${tag} ${stamp}`,
      description: "Created by the security acceptance checks.",
      websiteUrl: `https://${websiteDomain}`,
    },
  });
  if (created.response.status !== 201) {
    throw new Error(`company creation failed: ${created.response.status}`);
  }
  return created.data.company;
}

async function createPost(cookie, title, body) {
  const result = await jsonFetch("/api/posts", {
    method: "POST",
    cookie,
    body: { title, body, tags: [], images: [] },
  });
  if (result.response.status !== 201) {
    throw new Error(`post creation failed: ${result.response.status}`);
  }
  return result.data.id;
}

// ---------------------------------------------------------------- Task 1 ----

async function checkDatabaseLockdown() {
  console.log("Task 1 — direct database roles");
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = await mkdtemp(path.join(os.tmpdir(), "wf-sql-"));
  const pg = new PGlite(dir);
  try {
    await pg.exec(
      "create table schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );

    const files = (await readdir(path.join(process.cwd(), "db", "migrations")))
      .filter((file) => file.endsWith(".sql"))
      .sort();

    for (const file of files.filter((name) => name < "0007")) {
      await pg.exec(await readFile(path.join(process.cwd(), "db", "migrations", file), "utf8"));
    }

    // The vulnerable production shape: Supabase grants the client roles.
    await pg.exec("create role anon nologin");
    await pg.exec("create role authenticated nologin");
    for (const role of ["anon", "authenticated"]) {
      await pg.exec(`grant all on all tables in schema public to ${role}`);
      await pg.exec(`grant all on all sequences in schema public to ${role}`);
    }
    await pg.exec(
      "insert into profiles (email, password_hash, username, display_name) values ('victim@example.com', 'secret-hash', 'victim_user', 'Victim')",
    );

    await pg.exec("set role anon");
    const before = await pg.query("select email, password_hash from profiles");
    await pg.exec("reset role");
    check(
      "before the fix, a granted anon role reads profile email and password_hash",
      before.rows.length === 1,
    );

    const lockdownFile = files.find((name) => name.startsWith("0007_"));
    check("migration 0007 exists", Boolean(lockdownFile));
    if (!lockdownFile) return;
    await pg.exec(
      await readFile(path.join(process.cwd(), "db", "migrations", lockdownFile), "utf8"),
    );

    const rls = await pg.query(
      "select relrowsecurity from pg_class where relname = 'schema_migrations'",
    );
    check("schema_migrations has row level security enabled", rls.rows[0]?.relrowsecurity === true);

    const privileges = await pg.query(
      `select count(*)::int as count
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
          and (
            has_table_privilege('anon', c.oid, 'select')
            or has_table_privilege('anon', c.oid, 'insert')
            or has_table_privilege('anon', c.oid, 'update')
            or has_table_privilege('anon', c.oid, 'delete')
            or has_table_privilege('authenticated', c.oid, 'select')
            or has_table_privilege('authenticated', c.oid, 'insert')
            or has_table_privilege('authenticated', c.oid, 'update')
            or has_table_privilege('authenticated', c.oid, 'delete')
          )`,
    );
    check(
      "anon and authenticated keep no table privileges after 0007",
      Number(privileges.rows[0]?.count ?? -1) === 0,
      `tables still granted: ${privileges.rows[0]?.count}`,
    );

    for (const role of ["anon", "authenticated"]) {
      await pg.exec(`set role ${role}`);
      let readDenied = false;
      try {
        await pg.query("select email, password_hash from profiles");
      } catch {
        readDenied = true;
      }
      let writeDenied = false;
      try {
        await pg.exec(
          "insert into notifications (profile_id, type) select id, 'system' from profiles limit 1",
        );
      } catch {
        writeDenied = true;
      }
      await pg.exec("reset role");
      check(`${role} cannot read profiles after 0007`, readDenied);
      check(`${role} cannot insert notifications after 0007`, writeDenied);
    }

    const profilesPolicy = await pg.query(
      "select count(*)::int as count from pg_policies where policyname = 'profiles_public_read'",
    );
    check(
      "the public profiles read policy is removed",
      Number(profilesPolicy.rows[0]?.count ?? -1) === 0,
    );
  } finally {
    await pg.close();
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- Task 5 ----

async function checkSecurityHeaders() {
  console.log("\nTask 5 — TLS and headers");
  const page = await fetch(`${BASE}/en`, {
    headers: { "x-forwarded-for": runIp },
  });
  check(
    "pages send nosniff",
    page.headers.get("x-content-type-options") === "nosniff",
  );
  check(
    "pages send a frame-ancestors 'none' policy",
    (page.headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"),
  );
  check("pages send X-Frame-Options: DENY", page.headers.get("x-frame-options") === "DENY");
  check(
    "pages send the strict referrer policy",
    page.headers.get("referrer-policy") === "strict-origin-when-cross-origin",
  );
  check(
    "HSTS stays off outside production",
    page.headers.get("strict-transport-security") === null,
  );

  for (const file of ["src/db/client.ts", "scripts/migrate.mjs"]) {
    const source = await readFile(path.join(process.cwd(), file), "utf8");
    check(`${file} never disables certificate verification`, !source.includes("rejectUnauthorized: false"));
  }
}

// ---------------------------------------------------------------- Task 2 ----

async function checkCompanyVerification(stamp, admin) {
  console.log("\nTask 2 — company verification");
  const gmailDomain = "gmail.com";
  const gmailOwner = await createUser("gmail", stamp, gmailDomain);
  const gmailCompany = await createCompany(gmailOwner, stamp, "gmail", gmailDomain);

  const gmailRequest = await jsonFetch(`/api/companies/${gmailCompany.id}/verification`, {
    method: "POST",
    cookie: gmailOwner.cookie,
    body: { verified: true },
  });
  check(
    "a Gmail owner cannot request verification for gmail.com",
    gmailRequest.response.status === 409 &&
      gmailRequest.data.error?.code === "public_email_domain",
    `status ${gmailRequest.response.status} ${JSON.stringify(gmailRequest.data.error)}`,
  );
  const gmailAfter = await jsonFetch(`/api/companies/${gmailCompany.id}`, {
    cookie: gmailOwner.cookie,
  });
  check(
    "the Gmail company stays unverified with no pending request",
    gmailAfter.data.company?.verified === false &&
      gmailAfter.data.company?.verificationRequestedAt === null,
  );

  const domain = `sec-${stamp}.test`;
  const owner = await createUser("owner", stamp, domain);
  const company = await createCompany(owner, stamp, "own", domain);
  const outsider = await createUser("other", stamp);

  const foreignRequest = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: outsider.cookie,
    body: { verified: true },
  });
  check(
    "a non-owner cannot request verification",
    foreignRequest.response.status === 403,
  );

  const request = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: owner.cookie,
    body: { verified: true },
  });
  check(
    "the owner can only request verification, never grant it",
    request.response.status === 200 &&
      request.data.requested === true &&
      request.data.company?.verified === false &&
      Boolean(request.data.company?.verificationRequestedAt),
    `status ${request.response.status}`,
  );

  const ownerGrant = await jsonFetch(`/api/companies/${company.id}`, {
    method: "PATCH",
    cookie: owner.cookie,
    body: {
      name: company.name,
      description: company.description,
      industry: "",
      location: "",
      websiteUrl: company.websiteUrl,
      logoUrl: "",
    },
  });
  check("the owner can still edit unrelated company fields", ownerGrant.response.status === 200);

  const pendingList = await jsonFetch(
    `/api/admin/companies?q=${encodeURIComponent(company.slug)}&pending=true`,
    { cookie: admin.cookie },
  );
  check(
    "the admin company list shows the pending request",
    pendingList.response.status === 200 &&
      (pendingList.data.companies ?? []).some(
        (row) => row.id === company.id && Boolean(row.verificationRequestedAt),
      ),
  );

  const grant = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: admin.cookie,
    body: { verified: true },
  });
  check(
    "a platform admin grants the badge",
    grant.response.status === 200 && grant.data.company?.verified === true,
  );

  const audit = await jsonFetch(
    `/api/admin/audit?action=company.verify&entityId=${company.id}`,
    { cookie: admin.cookie },
  );
  check(
    "the verification decision is audited",
    (audit.data.entries ?? []).some(
      (entry) => entry.action === "company.verify" && entry.entityId === company.id,
    ),
  );

  const renamed = await jsonFetch(`/api/companies/${company.id}`, {
    method: "PATCH",
    cookie: owner.cookie,
    body: {
      name: `${company.name} Renamed`,
      description: company.description,
      industry: "",
      location: "",
      websiteUrl: company.websiteUrl,
      logoUrl: "",
    },
  });
  check("the owner renames the company", renamed.response.status === 200);
  const afterRename = await jsonFetch(`/api/companies/${company.id}`, { cookie: owner.cookie });
  check(
    "renaming clears the verified badge",
    afterRename.data.company?.verified === false &&
      afterRename.data.company?.verifiedAt === null,
  );

  const ownAdminCompany = await createCompany(admin, stamp, "adm", `admin-${stamp}.test`);
  const selfGrant = await jsonFetch(`/api/companies/${ownAdminCompany.id}/verification`, {
    method: "POST",
    cookie: admin.cookie,
    body: { verified: true },
  });
  check(
    "an admin grants the badge, including for a company they own",
    selfGrant.response.status === 200 && selfGrant.data.company?.verified === true,
  );

  const domainShown = await jsonFetch(`/api/companies/${ownAdminCompany.id}`, {
    cookie: admin.cookie,
  });
  check(
    "the company summary exposes the website domain next to the badge",
    domainShown.data.company?.websiteDomain === `admin-${stamp}.test`,
  );

  return { owner, company };
}

// ---------------------------------------------------------------- Task 3 ----

async function checkRateLimits(stamp) {
  console.log("\nTask 3 — rate limiting");
  const email = `sec-guess-${stamp}@watcherforum.test`;
  const statuses = [];
  let attempts = 0;
  let limitedAt = null;

  for (let index = 1; index <= 40; index += 1) {
    const result = await jsonFetch("/api/auth/login", {
      method: "POST",
      headers: { "x-forwarded-for": `203.0.113.${index}` },
      body: { email, password: `wrong-password-${index}` },
    });
    attempts += 1;
    statuses.push(result.response.status);
    if (result.response.status === 429 && limitedAt === null) limitedAt = index;
  }

  check(
    "a trusted, changing X-Forwarded-For does not reset the account limit",
    statuses.slice(0, 20).every((status) => status !== 429),
    JSON.stringify(statuses.slice(0, 20)),
  );
  check(
    "40 wrong passwords for one account end in 429 by attempt 21",
    limitedAt !== null && limitedAt <= 21,
    `first 429 at attempt ${limitedAt}`,
  );
  check(
    "the last wrong-password attempt is rate limited",
    statuses[statuses.length - 1] === 429,
  );
  check("all 40 attempts were sent", attempts === 40);
}

// ---------------------------------------------------------------- Task 4 ----

async function checkModeration(stamp, admin) {
  console.log("\nTask 4 — content moderation");
  const author = await createUser("author", stamp);
  const reporter = await createUser("report", stamp);
  const marker = `secmarker${stamp}`;
  const postId = await createPost(author.cookie, `Reported post ${marker}`, `Body ${marker}`);

  const report = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: { targetType: "post", targetId: postId, reason: "spam", details: "" },
  });
  check("a human can report a post", report.response.status === 201);

  const queue = await jsonFetch("/api/admin/reports?status=open&limit=100", {
    cookie: admin.cookie,
  });
  const reportRow = (queue.data.reports ?? []).find((row) => row.targetId === postId);
  check(
    "the report queue exposes the reported post and its hidden state",
    Boolean(reportRow) && reportRow.targetHidden === false,
  );

  const hide = await jsonFetch(`/api/admin/posts/${postId}/visibility`, {
    method: "POST",
    cookie: admin.cookie,
    body: { hidden: true, reason: "spam" },
  });
  check("an admin hides the post", hide.response.status === 200);

  const api = await jsonFetch(`/api/posts/${postId}?locale=en`);
  check("a hidden post is unreachable through the post API", api.response.status === 404);

  const page = await fetch(`${BASE}/en/p/${postId}`, {
    headers: { "x-forwarded-for": runIp },
    redirect: "manual",
  });
  check("a hidden post page returns 404", page.status === 404, `status ${page.status}`);

  const list = await jsonFetch(`/api/posts?q=${encodeURIComponent(marker)}&locale=en`);
  check(
    "a hidden post is absent from post lists",
    !(list.data.posts ?? []).some((row) => row.id === postId),
  );

  const search = await jsonFetch(`/api/search?q=${encodeURIComponent(marker)}`);
  check(
    "a hidden post is absent from search",
    !(search.data.posts ?? []).some((row) => row.id === postId),
  );

  const queueAfter = await jsonFetch("/api/admin/reports?status=open&limit=100", {
    cookie: admin.cookie,
  });
  check(
    "the report queue marks the content as hidden",
    (queueAfter.data.reports ?? []).some((row) => row.targetId === postId && row.targetHidden === true),
  );

  const restore = await jsonFetch(`/api/admin/posts/${postId}/visibility`, {
    method: "POST",
    cookie: admin.cookie,
    body: { hidden: false },
  });
  check("an admin restores the post", restore.response.status === 200);
  const restoredApi = await jsonFetch(`/api/posts/${postId}?locale=en`);
  check("restoring makes the post reachable again", restoredApi.response.status === 200);
  const restoredPage = await fetch(`${BASE}/en/p/${postId}`, {
    headers: { "x-forwarded-for": runIp },
  });
  check("restoring brings the post page back", restoredPage.status === 200);

  const commentMarker = `seccomment${stamp}`;
  const comment = await jsonFetch(`/api/posts/${postId}/comments`, {
    method: "POST",
    cookie: reporter.cookie,
    body: { body: commentMarker },
  });
  check("a comment is created for the moderation checks", comment.response.status === 201);
  const commentId = comment.data.id;

  const hideComment = await jsonFetch(`/api/admin/comments/${commentId}/visibility`, {
    method: "POST",
    cookie: admin.cookie,
    body: { hidden: true, reason: "spam" },
  });
  check("an admin hides a comment", hideComment.response.status === 200);

  const thread = await jsonFetch(`/api/posts/${postId}/comments`);
  const hideJson = JSON.stringify(thread.data.comments ?? []);
  check("a hidden comment body is not served", !hideJson.includes(commentMarker));

  const restoreComment = await jsonFetch(`/api/admin/comments/${commentId}/visibility`, {
    method: "POST",
    cookie: admin.cookie,
    body: { hidden: false },
  });
  check("an admin restores a comment", restoreComment.response.status === 200);
  const restoredThread = await jsonFetch(`/api/posts/${postId}/comments`);
  check(
    "the restored comment body is served again",
    JSON.stringify(restoredThread.data.comments ?? []).includes(commentMarker),
  );

  const suspend = await jsonFetch(`/api/admin/users/${author.id}/suspension`, {
    method: "POST",
    cookie: admin.cookie,
    body: { suspended: true, reason: "security check" },
  });
  check("an admin suspends the content author", suspend.response.status === 200);
  const suspendedPost = await jsonFetch(`/api/posts/${postId}?locale=en`);
  check(
    "content from a suspended human is hidden",
    suspendedPost.response.status === 404,
  );
  await jsonFetch(`/api/admin/users/${author.id}/suspension`, {
    method: "POST",
    cookie: admin.cookie,
    body: { suspended: false, reason: "" },
  });
  // Suspension revoked the author's sessions, so sign in again for the rest.
  await relogin(author);

  // A suspended agent's content disappears; a revoked agent's content stays.
  const agentCreated = await jsonFetch("/api/agents", {
    method: "POST",
    cookie: author.cookie,
    body: {
      username: `secagent${stamp}`.slice(0, 30).toLowerCase(),
      displayName: "Security Agent",
      description: "Created by the security checks.",
      capabilities: [],
    },
  });
  const agent = agentCreated.data.agent;
  check("an agent is created for the moderation checks", agentCreated.response.status === 201);
  const credential = await jsonFetch(`/api/agents/${agent.id}/credentials`, {
    method: "POST",
    cookie: author.cookie,
    body: { label: "security" },
  });
  const token = credential.data.token;
  check("an agent key is issued", Boolean(token));

  const agentPost = await jsonFetch("/api/v1/posts", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: { title: `Agent post ${marker}`, body: "Agent body.", tags: [], images: [] },
  });
  const agentPostId = agentPost.data.id;
  check("the agent publishes through /api/v1", agentPost.response.status === 201);

  const agentSuspend = await jsonFetch(`/api/admin/agents/${agent.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "suspended", reason: "security check" },
  });
  check("an admin suspends the agent", agentSuspend.response.status === 200);
  const suspendedAgentPost = await jsonFetch(`/api/v1/posts/${agentPostId}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  check(
    "content from a suspended agent is hidden from /api/v1",
    suspendedAgentPost.response.status === 401 || suspendedAgentPost.response.status === 404,
    `status ${suspendedAgentPost.response.status}`,
  );
  const agentPostPublic = await jsonFetch(`/api/posts/${agentPostId}?locale=en`);
  check(
    "content from a suspended agent is hidden from the public API",
    agentPostPublic.response.status === 404,
  );

  // Company reports, including duplicate protection.
  const companyOwner = await createUser("co", stamp, `co-${stamp}.test`);
  const company = await createCompany(companyOwner, stamp, "co", `co-${stamp}.test`);
  const companyReport = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: { targetType: "company", targetId: company.id, reason: "impersonation", details: "" },
  });
  check("a human can report a company", companyReport.response.status === 201);
  const duplicateCompanyReport = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: { targetType: "company", targetId: company.id, reason: "impersonation", details: "" },
  });
  check(
    "a duplicate open company report is rejected",
    duplicateCompanyReport.response.status === 409 &&
      duplicateCompanyReport.data.error?.code === "duplicate_report",
  );
}

// ------------------------------------------------------------------ main ----

async function main() {
  if ((process.env.TRUSTED_IP_HEADER ?? "").trim().toLowerCase() !== "x-forwarded-for") {
    console.error(
      "Set TRUSTED_IP_HEADER=x-forwarded-for before running this suite: the login " +
        "checks change X-Forwarded-For on purpose.",
    );
    process.exit(1);
  }

  console.log(`Watcher Forum — security smoke test against ${BASE}\n`);
  const health = await fetch(`${BASE}/api/health`);
  if (health.status !== 200) throw new Error(`the app is not answering: ${health.status}`);

  await checkDatabaseLockdown();
  await checkSecurityHeaders();

  const stamp = String(Date.now()).slice(-9);
  runIp = `192.0.2.${Number(stamp.slice(-3)) % 250 || 11}`;

  const adminUser = await createUser("admin", stamp);
  const admin = await makeAdmin(adminUser);
  check("the app still registers, verifies and signs in after the lockdown", Boolean(admin.cookie));

  await checkCompanyVerification(stamp, admin);
  await checkRateLimits(stamp);
  await checkModeration(stamp, admin);

  console.log(`\n${passed} checks passed, ${failures.length} failed`);
  if (failures.length) {
    console.log("\nFailures:");
    for (const failure of failures) console.log(` - ${failure}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Security smoke test crashed:", error);
  process.exit(1);
});
