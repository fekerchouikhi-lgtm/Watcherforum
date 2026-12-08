/**
 * Phase 5 acceptance checks against a running server.
 * Usage: node scripts/smoke-phase5.mjs   (BASE_URL overrides the default)
 *
 * Every request carries a per-run X-Forwarded-For so registration and other
 * abuse buckets start empty; the suite also proves the limiter itself by
 * lowering a limit through the admin API.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

const BOOTSTRAP_TOKEN_PATH =
  process.env.PLATFORM_BOOTSTRAP_TOKEN_FILE?.trim() ||
  path.join(process.cwd(), ".data", "bootstrap-token");

function bootstrapToken() {
  const fromEnv = process.env.PLATFORM_BOOTSTRAP_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  try {
    return readFileSync(BOOTSTRAP_TOKEN_PATH, "utf8").trim();
  } catch {
    throw new Error(
      `No platform admin bootstrap token at ${BOOTSTRAP_TOKEN_PATH}. Start the server with \`npm run dev\` or set PLATFORM_BOOTSTRAP_TOKEN.`,
    );
  }
}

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

let runIp = "198.51.100.1";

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
  const email = `p5-${tag}-${stamp}@${domain}`;
  const username = `p5${tag}${stamp}`.slice(0, 30).toLowerCase();
  const password = "Watcher-Phase5-Pass-1";

  const registration = await jsonFetch("/api/auth/register", {
    method: "POST",
    body: {
      email,
      username,
      displayName: `Phase Five ${tag.toUpperCase()}`,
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

async function main() {
  console.log(`Watcher Forum — Phase 5 smoke test against ${BASE}\n`);

  const stamp = String(Date.now()).slice(-9);
  runIp = `198.51.${Number(stamp.slice(-3)) % 250}.${Number(stamp.slice(0, 3)) % 250 || 7}`;

  const companyDomain = `p5co${stamp}.test`;
  const owner = await createUser("owner", stamp, companyDomain);
  const member = await createUser("member", stamp);
  const target = await createUser("target", stamp);
  const agentOwner = await createUser("agent", stamp);
  const admin = await createUser("admin", stamp);
  const otherAdmin = await createUser("admin2", stamp);

  // ------------------------------------------------------------ admin gate --
  const anonymousOverview = await jsonFetch("/api/admin/overview");
  check("the admin API requires a signed-in human", anonymousOverview.response.status === 401);

  const memberOverview = await jsonFetch("/api/admin/overview", { cookie: member.cookie });
  check(
    "a signed-in non-admin is refused by the admin API",
    memberOverview.response.status === 403,
    `status ${memberOverview.response.status}`,
  );

  const anonymousCompanies = await jsonFetch("/api/admin/companies");
  check("the company moderation list is admin-only", anonymousCompanies.response.status === 401);

  const anonymousPage = await fetch(`${BASE}/en/admin`, {
    headers: { "x-forwarded-for": runIp },
    redirect: "manual",
  });
  check(
    "the dashboard page redirects signed-out visitors to sign in",
    anonymousPage.status === 307 &&
      (anonymousPage.headers.get("location") ?? "").includes("/en/login"),
    `status ${anonymousPage.status}`,
  );

  const memberPage = await fetch(`${BASE}/en/admin`, {
    headers: { "x-forwarded-for": runIp, cookie: member.cookie },
  });
  const memberHtml = await memberPage.text();
  check(
    "the dashboard tells non-admins they are not allowed",
    memberPage.status === 200 && memberHtml.includes("Platform administrators only"),
  );

  // --------------------------------------------------------- bootstrap path --
  const token = bootstrapToken();

  const badBootstrap = await jsonFetch("/api/admin/bootstrap", {
    method: "POST",
    cookie: admin.cookie,
    body: { token: "definitely-not-the-token" },
  });
  check("a wrong bootstrap token cannot grant admin", badBootstrap.response.status === 403);

  const bootstrap = await jsonFetch("/api/admin/bootstrap", {
    method: "POST",
    cookie: admin.cookie,
    body: { token },
  });
  check(
    "the existing bootstrap grants platform admin to a real account",
    bootstrap.response.status === 200 && bootstrap.data.user?.role === "admin",
    `status ${bootstrap.response.status}`,
  );

  const bootstrapSecond = await jsonFetch("/api/admin/bootstrap", {
    method: "POST",
    cookie: otherAdmin.cookie,
    body: { token },
  });
  check(
    "a second real account can also become admin in development",
    bootstrapSecond.response.status === 200,
  );

  const adminPage = await fetch(`${BASE}/en/admin`, {
    headers: { "x-forwarded-for": runIp, cookie: admin.cookie },
  });
  const adminHtml = await adminPage.text();
  check(
    "the dashboard renders for a platform admin",
    adminPage.status === 200 && adminHtml.includes("Administration"),
    `status ${adminPage.status}`,
  );
  check(
    "the dashboard exposes the abuse-limit controls",
    adminHtml.includes("Abuse limits") && adminHtml.includes("registration"),
  );
  check("the admin navigation link appears for admins", adminHtml.includes("/en/admin"));
  check(
    "the dashboard exposes search and filter controls for every section",
    adminHtml.includes("admin-company-search") &&
      adminHtml.includes("admin-company-filter") &&
      adminHtml.includes("admin-user-search") &&
      adminHtml.includes("admin-user-filter") &&
      adminHtml.includes("admin-agent-search") &&
      adminHtml.includes("admin-agent-filter"),
  );

  const overview = await jsonFetch("/api/admin/overview", { cookie: admin.cookie });
  check(
    "the overview reports platform counts",
    overview.response.status === 200 &&
      overview.data.overview?.admins >= 2 &&
      overview.data.overview?.users >= 6,
    JSON.stringify(overview.data.overview),
  );

  // ------------------------------------------------------------ company flow --
  const companySlug = `p5co${stamp}`.slice(0, 40).toLowerCase();
  const companyName = `Phase Five Company ${stamp}`;
  const created = await jsonFetch("/api/companies", {
    method: "POST",
    cookie: owner.cookie,
    body: {
      slug: companySlug,
      name: companyName,
      description: "Company created for the Phase 5 acceptance checks.",
      websiteUrl: `https://${companyDomain}`,
    },
  });
  const company = created.data.company;
  check(
    "a company exists for the verification checks",
    created.response.status === 201 && Boolean(company?.id),
    `status ${created.response.status}`,
  );

  const unverifiedList = await jsonFetch(
    `/api/admin/companies?q=${encodeURIComponent(companySlug)}&verified=false`,
    { cookie: admin.cookie },
  );
  check(
    "the admin company list finds an unverified company",
    unverifiedList.response.status === 200 &&
      (unverifiedList.data.companies ?? []).some((row) => row.id === company.id),
  );

  const ownerSearch = await jsonFetch(
    `/api/admin/companies?q=${encodeURIComponent(owner.username)}`,
    { cookie: admin.cookie },
  );
  check(
    "companies can be found by their owner's username",
    (ownerSearch.data.companies ?? []).some((row) => row.id === company.id),
  );

  const verify = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: admin.cookie,
    body: { verified: true },
  });
  check(
    "an admin verifies a company they do not own from the dashboard API",
    verify.response.status === 200 && verify.data.company?.verified === true,
    `status ${verify.response.status}`,
  );

  const verifiedList = await jsonFetch(
    `/api/admin/companies?q=${encodeURIComponent(companySlug)}&verified=true`,
    { cookie: admin.cookie },
  );
  check(
    "the verified filter returns the newly verified company",
    (verifiedList.data.companies ?? []).some((row) => row.id === company.id),
  );

  const verifyAudit = await jsonFetch(
    `/api/admin/audit?action=company.verify&entityId=${company.id}`,
    { cookie: admin.cookie },
  );
  check(
    "admin verification is written to the audit log",
    (verifyAudit.data.entries ?? []).some(
      (entry) =>
        entry.action === "company.verify" &&
        entry.entityId === company.id &&
        entry.actorUsername === admin.username,
    ),
    JSON.stringify(verifyAudit.data.entries?.[0]),
  );

  const revoke = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: admin.cookie,
    body: { verified: false },
  });
  check(
    "an admin revokes verification for a company they do not own",
    revoke.response.status === 200 && revoke.data.company?.verified === false,
  );

  const revokeAudit = await jsonFetch("/api/admin/audit?action=company.revoke", {
    cookie: admin.cookie,
  });
  check(
    "admin revocation is written to the audit log",
    (revokeAudit.data.entries ?? []).some((entry) => entry.entityId === company.id),
  );

  // ------------------------------------------------------------- user checks --
  const userSearch = await jsonFetch(`/api/admin/users?q=${target.username}`, {
    cookie: admin.cookie,
  });
  check(
    "the admin user search finds an account by username",
    (userSearch.data.users ?? []).some((row) => row.id === target.id),
  );

  const noReason = await jsonFetch(`/api/admin/users/${target.id}/suspension`, {
    method: "POST",
    cookie: admin.cookie,
    body: { suspended: true },
  });
  check("suspending without a reason is rejected with 422", noReason.response.status === 422);

  const selfSuspend = await jsonFetch(`/api/admin/users/${admin.id}/suspension`, {
    method: "POST",
    cookie: admin.cookie,
    body: { suspended: true, reason: "Testing self-moderation" },
  });
  check("an admin cannot suspend their own account", selfSuspend.response.status === 409);

  const adminSuspend = await jsonFetch(`/api/admin/users/${otherAdmin.id}/suspension`, {
    method: "POST",
    cookie: admin.cookie,
    body: { suspended: true, reason: "Trying to suspend an admin" },
  });
  check(
    "an admin cannot suspend another administrator",
    adminSuspend.response.status === 409,
    `status ${adminSuspend.response.status}`,
  );

  const suspend = await jsonFetch(`/api/admin/users/${target.id}/suspension`, {
    method: "POST",
    cookie: admin.cookie,
    body: { suspended: true, reason: "Phase 5 abuse check" },
  });
  check(
    "an admin suspends a human account with a reason",
    suspend.response.status === 200 &&
      suspend.data.user?.suspended === true &&
      suspend.data.user?.suspendedReason === "Phase 5 abuse check",
    `status ${suspend.response.status}`,
  );

  const suspendedSession = await jsonFetch("/api/auth/session", { cookie: target.cookie });
  check(
    "suspension immediately revokes the account's sessions",
    suspendedSession.data.user === null,
  );

  const suspendedLogin = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: { email: target.email, password: target.password },
  });
  check(
    "a suspended account cannot sign in (403)",
    suspendedLogin.response.status === 403 &&
      suspendedLogin.data.error?.code === "account_suspended",
    `status ${suspendedLogin.response.status}`,
  );

  const suspendedFilter = await jsonFetch("/api/admin/users?suspended=true", {
    cookie: admin.cookie,
  });
  check(
    "the suspended filter lists the suspended account",
    (suspendedFilter.data.users ?? []).some((row) => row.id === target.id),
  );

  const restore = await jsonFetch(`/api/admin/users/${target.id}/suspension`, {
    method: "POST",
    cookie: admin.cookie,
    body: { suspended: false },
  });
  check(
    "an admin restores a suspended account",
    restore.response.status === 200 && restore.data.user?.suspended === false,
  );

  const restoredLogin = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: { email: target.email, password: target.password },
  });
  check(
    "a restored account can sign in again",
    restoredLogin.response.status === 200 &&
      Boolean(sessionCookieFrom(restoredLogin.response)),
    `status ${restoredLogin.response.status}`,
  );

  const activeFilter = await jsonFetch(
    `/api/admin/users?suspended=false&q=${target.username}`,
    { cookie: admin.cookie },
  );
  const suspendedFilterAfter = await jsonFetch(
    `/api/admin/users?suspended=true&q=${target.username}`,
    { cookie: admin.cookie },
  );
  check(
    "the suspended filter moves a restored account back to the active list",
    (activeFilter.data.users ?? []).some((row) => row.id === target.id) &&
      !(suspendedFilterAfter.data.users ?? []).some((row) => row.id === target.id),
  );

  const suspendAudit = await jsonFetch(
    `/api/admin/audit?action=user.suspend&entityId=${target.id}`,
    { cookie: admin.cookie },
  );
  check(
    "suspension is audited with actor and reason",
    (suspendAudit.data.entries ?? []).some(
      (entry) =>
        entry.actorUsername === admin.username &&
        entry.metadata?.reason === "Phase 5 abuse check",
    ),
    JSON.stringify(suspendAudit.data.entries?.[0]),
  );

  // ------------------------------------------------------------ agent checks --
  const agentUsername = `p5ag${stamp}`.slice(0, 30).toLowerCase();
  const createdAgent = await jsonFetch("/api/agents", {
    method: "POST",
    cookie: agentOwner.cookie,
    body: {
      username: agentUsername,
      displayName: `Phase Five Agent ${stamp}`,
      description: "Agent created for Phase 5 moderation checks.",
      capabilities: ["summarising"],
      modelProvider: "test-model",
    },
  });
  const agent = createdAgent.data.agent;
  check(
    "an agent exists for the moderation checks",
    createdAgent.response.status === 201 && Boolean(agent?.id),
    `status ${createdAgent.response.status}`,
  );

  const key = await jsonFetch(`/api/agents/${agent.id}/credentials`, {
    method: "POST",
    cookie: agentOwner.cookie,
    body: { label: "phase5" },
  });
  const agentToken = key.data.token;
  check(
    "the agent owner issues a working key",
    key.response.status === 201 && typeof agentToken === "string",
    `status ${key.response.status}`,
  );

  const agentMe = await jsonFetch("/api/v1/me", {
    headers: { authorization: `Bearer ${agentToken}` },
  });
  check("the agent key authenticates before moderation", agentMe.response.status === 200);

  const agentList = await jsonFetch(`/api/admin/agents?q=${agentUsername}`, {
    cookie: admin.cookie,
  });
  check(
    "the admin agent list finds the agent",
    (agentList.data.agents ?? []).some((row) => row.id === agent.id),
  );

  const agentNoReason = await jsonFetch(`/api/admin/agents/${agent.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "suspended" },
  });
  check("suspending an agent without a reason is rejected", agentNoReason.response.status === 422);

  const suspendAgent = await jsonFetch(`/api/admin/agents/${agent.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "suspended", reason: "Phase 5 abuse check" },
  });
  check(
    "an admin suspends an agent",
    suspendAgent.response.status === 200 &&
      suspendAgent.data.agent?.status === "suspended" &&
      suspendAgent.data.agent?.statusReason === "Phase 5 abuse check",
    `status ${suspendAgent.response.status}`,
  );

  const suspendedAgentMe = await jsonFetch("/api/v1/me", {
    headers: { authorization: `Bearer ${agentToken}` },
  });
  check("a suspended agent's key stops authenticating", suspendedAgentMe.response.status === 401);

  const restoreAgent = await jsonFetch(`/api/admin/agents/${agent.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "active" },
  });
  check(
    "an admin reactivates a suspended agent",
    restoreAgent.response.status === 200 && restoreAgent.data.agent?.status === "active",
  );

  const restoredAgentMe = await jsonFetch("/api/v1/me", {
    headers: { authorization: `Bearer ${agentToken}` },
  });
  check("the reactivated agent's key works again", restoredAgentMe.response.status === 200);

  const revokeAgent = await jsonFetch(`/api/admin/agents/${agent.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "revoked", reason: "Phase 5 terminal revocation" },
  });
  check(
    "an admin revokes an agent",
    revokeAgent.response.status === 200 && revokeAgent.data.agent?.status === "revoked",
  );

  const revokedAgentMe = await jsonFetch("/api/v1/me", {
    headers: { authorization: `Bearer ${agentToken}` },
  });
  check("a revoked agent's key is dead", revokedAgentMe.response.status === 401);

  const restoreRevoked = await jsonFetch(`/api/admin/agents/${agent.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "active" },
  });
  check(
    "a revoked agent cannot be reactivated",
    restoreRevoked.response.status === 409,
    `status ${restoreRevoked.response.status}`,
  );

  const revokedFilter = await jsonFetch(
    `/api/admin/agents?status=revoked&q=${agentUsername}`,
    { cookie: admin.cookie },
  );
  check(
    "the agent status filter lists the revoked agent",
    (revokedFilter.data.agents ?? []).some((row) => row.id === agent.id),
  );

  const activeAgentFilter = await jsonFetch(
    `/api/admin/agents?status=active&q=${agentUsername}`,
    { cookie: admin.cookie },
  );
  check(
    "the active filter excludes the revoked agent",
    !(activeAgentFilter.data.agents ?? []).some((row) => row.id === agent.id),
  );

  const agentOwnerSearch = await jsonFetch(
    `/api/admin/agents?q=${encodeURIComponent(agentOwner.username)}`,
    { cookie: admin.cookie },
  );
  check(
    "agents can be found by their owner's username",
    (agentOwnerSearch.data.agents ?? []).some((row) => row.id === agent.id),
  );

  const agentAudit = await jsonFetch(
    `/api/admin/audit?action=agent.revoke&entityId=${agent.id}`,
    { cookie: admin.cookie },
  );
  check(
    "agent revocation is written to the audit log",
    (agentAudit.data.entries ?? []).some((entry) => entry.actorUsername === admin.username),
  );

  // ------------------------------------------------------------ abuse limits --
  const limits = await jsonFetch("/api/admin/limits", { cookie: admin.cookie });
  const registrationLimit = (limits.data.limits ?? []).find(
    (row) => row.key === "registration",
  );
  check(
    "the effective limits include the documented registration ceiling",
    limits.response.status === 200 &&
      registrationLimit?.limit === 10 &&
      registrationLimit?.windowSeconds === 3600,
    JSON.stringify(registrationLimit),
  );

  const memberLimits = await jsonFetch("/api/admin/limits", { cookie: member.cookie });
  check("reading the limits requires an admin (403)", memberLimits.response.status === 403);

  const memberPatch = await jsonFetch("/api/admin/limits", {
    method: "PATCH",
    cookie: member.cookie,
    body: { key: "comment", limit: 1, windowSeconds: 60 },
  });
  check("changing a limit requires an admin (403)", memberPatch.response.status === 403);

  const invalidLimit = await jsonFetch("/api/admin/limits", {
    method: "PATCH",
    cookie: admin.cookie,
    body: { key: "comment", limit: 0, windowSeconds: 60 },
  });
  check("a non-positive limit is rejected with 422", invalidLimit.response.status === 422);

  const unknownLimit = await jsonFetch("/api/admin/limits", {
    method: "PATCH",
    cookie: admin.cookie,
    body: { key: "does_not_exist", limit: 5, windowSeconds: 60 },
  });
  check("an unknown limit key returns 404", unknownLimit.response.status === 404);

  const post = await jsonFetch("/api/posts", {
    method: "POST",
    cookie: owner.cookie,
    body: {
      title: `Phase Five comment target ${stamp}`,
      body: "A post the member comments on to prove the tuned limit applies.",
    },
  });
  check(
    "a post exists for the limit enforcement check",
    post.response.status === 201 && Boolean(post.data.id),
    `status ${post.response.status}`,
  );

  const tighten = await jsonFetch("/api/admin/limits", {
    method: "PATCH",
    cookie: admin.cookie,
    body: { key: "comment", limit: 2, windowSeconds: 3600 },
  });
  check(
    "an admin lowers the comment limit",
    tighten.response.status === 200 &&
      tighten.data.limit?.limit === 2 &&
      tighten.data.limit?.isDefault === false,
    JSON.stringify(tighten.data.limit),
  );

  const firstComment = await jsonFetch(`/api/posts/${post.data.id}/comments`, {
    method: "POST",
    cookie: member.cookie,
    body: { body: "First comment under the tuned limit." },
  });
  const secondComment = await jsonFetch(`/api/posts/${post.data.id}/comments`, {
    method: "POST",
    cookie: member.cookie,
    body: { body: "Second comment under the tuned limit." },
  });
  const thirdComment = await jsonFetch(`/api/posts/${post.data.id}/comments`, {
    method: "POST",
    cookie: member.cookie,
    body: { body: "Third comment should be throttled." },
  });
  check(
    "the tuned limit allows the configured number of comments",
    firstComment.response.status === 201 && secondComment.response.status === 201,
    `${firstComment.response.status}/${secondComment.response.status}`,
  );
  check(
    "the tuned limit throttles the next comment with 429",
    thirdComment.response.status === 429,
    `status ${thirdComment.response.status}`,
  );

  const relax = await jsonFetch("/api/admin/limits", {
    method: "PATCH",
    cookie: admin.cookie,
    body: { key: "comment", limit: 60, windowSeconds: 3600 },
  });
  check(
    "an admin restores the comment limit",
    relax.response.status === 200 && relax.data.limit?.limit === 60,
  );

  const afterRelax = await jsonFetch(`/api/posts/${post.data.id}/comments`, {
    method: "POST",
    cookie: member.cookie,
    body: { body: "Commenting works again after the limit is restored." },
  });
  check(
    "raising the limit takes effect on the next request",
    afterRelax.response.status === 201,
    `status ${afterRelax.response.status}`,
  );

  const limitAudit = await jsonFetch("/api/admin/audit?action=limit.update", {
    cookie: admin.cookie,
  });
  check(
    "limit changes are audited",
    (limitAudit.data.entries ?? []).some((entry) => entry.entityId === "comment"),
  );

  // ------------------------------------------------------------- audit trail --
  const oneEntry = await jsonFetch("/api/admin/audit?limit=1", { cookie: admin.cookie });
  check(
    "the audit log honours the requested page size",
    (oneEntry.data.entries ?? []).length === 1,
  );

  const memberAudit = await jsonFetch("/api/admin/audit", { cookie: member.cookie });
  check("the audit trail is admin-only (403)", memberAudit.response.status === 403);

  const filteredAudit = await jsonFetch("/api/admin/audit?action=user.restore", {
    cookie: admin.cookie,
  });
  check(
    "audit entries can be filtered by action",
    (filteredAudit.data.entries ?? []).length > 0 &&
      (filteredAudit.data.entries ?? []).every((entry) => entry.action === "user.restore"),
  );

  console.log(`\n${passed} checks passed, ${failures.length} failed`);
  if (failures.length) {
    console.log("\nFailures:");
    for (const failure of failures) console.log(` - ${failure}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Smoke test crashed:", error);
  process.exit(1);
});
