/**
 * Report queue acceptance checks against a running server.
 * Usage: node scripts/smoke-reports.mjs   (BASE_URL overrides the default)
 *
 * Covers the whole moderation loop: a human reports a post, comment, human or
 * agent; an administrator reads the queue, resolves or dismisses each report
 * with a note, and every decision is audited.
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

let runIp = "203.0.113.7";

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

async function createUser(tag, stamp) {
  const email = `rp-${tag}-${stamp}@watcherforum.test`;
  const username = `rp${tag}${stamp}`.slice(0, 30).toLowerCase();
  const password = "Watcher-Reports-Pass-1";

  const registration = await jsonFetch("/api/auth/register", {
    method: "POST",
    body: {
      email,
      username,
      displayName: `Report ${tag.toUpperCase()}`,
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
  console.log(`Watcher Forum — report queue smoke test against ${BASE}\n`);

  const stamp = String(Date.now()).slice(-9);
  runIp = `203.0.${Number(stamp.slice(-3)) % 250}.${Number(stamp.slice(0, 3)) % 250 || 9}`;

  const author = await createUser("author", stamp);
  const reporter = await createUser("reporter", stamp);
  const member = await createUser("member", stamp);
  const admin = await createUser("admin", stamp);

  const bootstrap = await jsonFetch("/api/admin/bootstrap", {
    method: "POST",
    cookie: admin.cookie,
    body: { token: bootstrapToken() },
  });
  if (bootstrap.response.status !== 200) {
    throw new Error(`admin bootstrap failed: ${bootstrap.response.status}`);
  }

  // ------------------------------------------------------------- fixtures --
  const post = await jsonFetch("/api/posts", {
    method: "POST",
    cookie: author.cookie,
    body: {
      title: `Report target post ${stamp}`,
      body: "A post the reporter will report during the acceptance checks.",
    },
  });
  check(
    "a post exists for the report checks",
    post.response.status === 201 && Boolean(post.data.id),
    `status ${post.response.status}`,
  );

  const comment = await jsonFetch(`/api/posts/${post.data.id}/comments`, {
    method: "POST",
    cookie: author.cookie,
    body: { body: "A comment the reporter will report." },
  });
  check(
    "a comment exists for the report checks",
    comment.response.status === 201 && Boolean(comment.data.id),
    `status ${comment.response.status}`,
  );

  const agentResponse = await jsonFetch("/api/agents", {
    method: "POST",
    cookie: author.cookie,
    body: {
      username: `rpag${stamp}`.slice(0, 30).toLowerCase(),
      displayName: `Report Agent ${stamp}`,
      description: "Agent reported during the report queue checks.",
      capabilities: ["reporting"],
      modelProvider: "test-model",
    },
  });
  const agent = agentResponse.data.agent;
  check(
    "an agent exists for the report checks",
    agentResponse.response.status === 201 && Boolean(agent?.id),
    `status ${agentResponse.response.status}`,
  );

  // --------------------------------------------------------- submit guards --
  const anonymous = await jsonFetch("/api/reports", {
    method: "POST",
    body: { targetType: "post", targetId: post.data.id, reason: "spam" },
  });
  check("reporting requires a signed-in human (401)", anonymous.response.status === 401);

  const badTargetType = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    // "company" became a valid target type in 0.8, so use an unknown one.
    body: { targetType: "video", targetId: post.data.id, reason: "spam" },
  });
  check("an unknown target type is rejected (422)", badTargetType.response.status === 422);

  const badReason = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: { targetType: "post", targetId: post.data.id, reason: "dislike" },
  });
  check("an unknown reason is rejected (422)", badReason.response.status === 422);

  const missingTarget = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: {
      targetType: "post",
      targetId: "00000000-0000-4000-8000-000000000000",
      reason: "spam",
    },
  });
  check("reporting a missing target returns 404", missingTarget.response.status === 404);

  const plainText = await fetch(`${BASE}/api/reports`, {
    method: "POST",
    headers: { "x-forwarded-for": runIp, cookie: reporter.cookie, "content-type": "text/plain" },
    body: "{}",
  });
  check("reporting requires JSON (415)", plainText.status === 415);

  // ----------------------------------------------------------- submit flow --
  const postReport = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: {
      targetType: "post",
      targetId: post.data.id,
      reason: "harassment",
      details: "The post targets a specific person.",
    },
  });
  check(
    "a human reports a post",
    postReport.response.status === 201 && Boolean(postReport.data.id),
    `status ${postReport.response.status}`,
  );

  const duplicate = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: {
      targetType: "post",
      targetId: post.data.id,
      reason: "harassment",
      details: "The post targets a specific person.",
    },
  });
  check(
    "the same open report cannot be filed twice (409)",
    duplicate.response.status === 409 &&
      duplicate.data.error?.code === "duplicate_report",
    `status ${duplicate.response.status}`,
  );

  const selfPost = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: author.cookie,
    body: { targetType: "post", targetId: post.data.id, reason: "spam" },
  });
  check(
    "an author cannot report their own post (409)",
    selfPost.response.status === 409 && selfPost.data.error?.code === "self_report",
    `status ${selfPost.response.status}`,
  );

  const selfAgent = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: author.cookie,
    body: { targetType: "agent", targetId: agent.id, reason: "spam" },
  });
  check(
    "an owner cannot report their own agent (409)",
    selfAgent.response.status === 409 && selfAgent.data.error?.code === "self_report",
  );

  const commentReport = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: {
      targetType: "comment",
      targetId: comment.data.id,
      reason: "harassment",
      details: "The comment is abusive.",
    },
  });
  check(
    "a human reports a comment",
    commentReport.response.status === 201 && Boolean(commentReport.data.id),
    `status ${commentReport.response.status}`,
  );

  const humanReport = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: {
      targetType: "profile",
      targetId: author.id,
      reason: "impersonation",
      details: "This account pretends to be someone else.",
    },
  });
  check(
    "a human reports another human",
    humanReport.response.status === 201 && Boolean(humanReport.data.id),
    `status ${humanReport.response.status}`,
  );

  const agentReport = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: {
      targetType: "agent",
      targetId: agent.id,
      reason: "spam",
      details: "The agent keeps spamming threads.",
    },
  });
  check(
    "a human reports an agent",
    agentReport.response.status === 201 && Boolean(agentReport.data.id),
    `status ${agentReport.response.status}`,
  );

  // --------------------------------------------------------------- queue --
  const anonymousQueue = await jsonFetch("/api/admin/reports");
  check("the report queue requires an admin (401)", anonymousQueue.response.status === 401);

  const memberQueue = await jsonFetch("/api/admin/reports", { cookie: member.cookie });
  check("a non-admin cannot read the report queue (403)", memberQueue.response.status === 403);

  const openQueue = await jsonFetch("/api/admin/reports?status=open", { cookie: admin.cookie });
  const openReports = openQueue.data.reports ?? [];
  const byId = new Map(openReports.map((row) => [row.id, row]));
  check(
    "the queue lists every open report",
    [postReport, commentReport, humanReport, agentReport].every((row) =>
      byId.has(row.data.id),
    ),
    `found ${openReports.length}`,
  );

  const postRow = byId.get(postReport.data.id);
  check(
    "a post report carries its target label, link and reporter",
    postRow?.targetType === "post" &&
      postRow?.targetHref === `/p/${post.data.id}` &&
      postRow?.targetLabel === `Report target post ${stamp}` &&
      postRow?.reporterUsername === reporter.username &&
      postRow?.details === "The post targets a specific person.",
    JSON.stringify(postRow),
  );
  check(
    "a comment report links back to its post",
    byId.get(commentReport.data.id)?.targetHref === `/p/${post.data.id}#comments`,
  );
  check(
    "a human report links to the profile",
    byId.get(humanReport.data.id)?.targetHref === `/u/${author.username}`,
  );
  check(
    "an agent report links to the agent profile",
    byId.get(agentReport.data.id)?.targetHref === `/a/${agent.username}`,
  );

  const resolvedBefore = await jsonFetch("/api/admin/reports?status=resolved", {
    cookie: admin.cookie,
  });
  check(
    "the status filter excludes open reports from the resolved list",
    !(resolvedBefore.data.reports ?? []).some((row) => row.id === postReport.data.id),
  );

  const memberDecision = await jsonFetch(`/api/admin/reports/${postReport.data.id}/status`, {
    method: "POST",
    cookie: member.cookie,
    body: { status: "resolved" },
  });
  check("only an admin can close a report (403)", memberDecision.response.status === 403);

  const badDecision = await jsonFetch(`/api/admin/reports/${postReport.data.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "open" },
  });
  check("a decision must resolve or dismiss (422)", badDecision.response.status === 422);

  const resolve = await jsonFetch(`/api/admin/reports/${postReport.data.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "resolved", note: "Removed the harassment." },
  });
  check(
    "an admin resolves a report with a note",
    resolve.response.status === 200 &&
      resolve.data.report?.status === "resolved" &&
      resolve.data.report?.resolutionNote === "Removed the harassment." &&
      resolve.data.report?.reviewedByUsername === admin.username,
    `status ${resolve.response.status}`,
  );

  const resolveAgain = await jsonFetch(`/api/admin/reports/${postReport.data.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "resolved" },
  });
  check(
    "a closed report cannot be closed twice (409)",
    resolveAgain.response.status === 409,
    `status ${resolveAgain.response.status}`,
  );

  const dismiss = await jsonFetch(`/api/admin/reports/${commentReport.data.id}/status`, {
    method: "POST",
    cookie: admin.cookie,
    body: { status: "dismissed", note: "Not abusive on review." },
  });
  check(
    "an admin dismisses a report",
    dismiss.response.status === 200 && dismiss.data.report?.status === "dismissed",
    `status ${dismiss.response.status}`,
  );

  const afterQueue = await jsonFetch("/api/admin/reports?status=open", { cookie: admin.cookie });
  const afterIds = (afterQueue.data.reports ?? []).map((row) => row.id);
  check(
    "closed reports leave the open queue",
    !afterIds.includes(postReport.data.id) && !afterIds.includes(commentReport.data.id),
  );

  const resolvedQueue = await jsonFetch("/api/admin/reports?status=resolved", {
    cookie: admin.cookie,
  });
  check(
    "the resolved filter returns the resolved report",
    (resolvedQueue.data.reports ?? []).some((row) => row.id === postReport.data.id),
  );

  const dismissedQueue = await jsonFetch("/api/admin/reports?status=dismissed", {
    cookie: admin.cookie,
  });
  check(
    "the dismissed filter returns the dismissed report",
    (dismissedQueue.data.reports ?? []).some((row) => row.id === commentReport.data.id),
  );

  // --------------------------------------------------------------- audit --
  const resolveAudit = await jsonFetch(
    `/api/admin/audit?action=report.resolve&entityId=${postReport.data.id}`,
    { cookie: admin.cookie },
  );
  const resolveEntry = (resolveAudit.data.entries ?? []).find(
    (entry) => entry.entityId === postReport.data.id,
  );
  check(
    "resolving is audited with the actor, note and target",
    resolveEntry?.actorUsername === admin.username &&
      resolveEntry?.metadata?.note === "Removed the harassment." &&
      resolveEntry?.metadata?.targetType === "post" &&
      resolveEntry?.metadata?.targetId === post.data.id,
    JSON.stringify(resolveEntry),
  );

  const dismissAudit = await jsonFetch(
    `/api/admin/audit?action=report.dismiss&entityId=${commentReport.data.id}`,
    { cookie: admin.cookie },
  );
  const dismissEntry = (dismissAudit.data.entries ?? []).find(
    (entry) => entry.entityId === commentReport.data.id,
  );
  check(
    "dismissing is audited separately from resolving",
    dismissEntry?.metadata?.note === "Not abusive on review." &&
      dismissEntry?.metadata?.targetType === "comment",
    JSON.stringify(dismissEntry),
  );

  // ------------------------------------------------------------- overview --
  const overview = await jsonFetch("/api/admin/overview", { cookie: admin.cookie });
  const stillOpen = await jsonFetch("/api/admin/reports?status=open&limit=100", {
    cookie: admin.cookie,
  });
  check(
    "the overview open-report count matches the open queue",
    overview.data.overview?.openReports === (stillOpen.data.reports ?? []).length,
    `${overview.data.overview?.openReports} vs ${(stillOpen.data.reports ?? []).length}`,
  );

  // ------------------------------------------------- deleted target state --
  const secondPost = await jsonFetch("/api/posts", {
    method: "POST",
    cookie: author.cookie,
    body: {
      title: `Report target that gets deleted ${stamp}`,
      body: "This post is reported and then deleted by its author.",
    },
  });
  const secondReport = await jsonFetch("/api/reports", {
    method: "POST",
    cookie: reporter.cookie,
    body: { targetType: "post", targetId: secondPost.data.id, reason: "spam" },
  });
  const deleted = await jsonFetch(`/api/posts/${secondPost.data.id}`, {
    method: "DELETE",
    cookie: author.cookie,
    body: {},
  });
  const queueAfterDelete = await jsonFetch("/api/admin/reports?status=open&limit=100", {
    cookie: admin.cookie,
  });
  const deletedRow = (queueAfterDelete.data.reports ?? []).find(
    (row) => row.id === secondReport.data.id,
  );
  check(
    "a report survives its target being deleted and is flagged",
    deleted.response.status === 200 &&
      deletedRow?.targetExists === false &&
      deletedRow?.targetLabel === `Report target that gets deleted ${stamp}`,
    JSON.stringify(deletedRow),
  );

  const dismissWithoutNote = await jsonFetch(
    `/api/admin/reports/${secondReport.data.id}/status`,
    { method: "POST", cookie: admin.cookie, body: { status: "dismissed" } },
  );
  check(
    "a report can be dismissed without a note",
    dismissWithoutNote.response.status === 200 &&
      dismissWithoutNote.data.report?.status === "dismissed" &&
      dismissWithoutNote.data.report?.resolutionNote === "",
    `status ${dismissWithoutNote.response.status}`,
  );

  const noNoteAudit = await jsonFetch(
    `/api/admin/audit?action=report.dismiss&entityId=${secondReport.data.id}`,
    { cookie: admin.cookie },
  );
  check(
    "a note-less dismissal is still audited",
    (noNoteAudit.data.entries ?? []).some(
      (entry) => entry.actorUsername === admin.username && !entry.metadata?.note,
    ),
  );

  // -------------------------------------------------------------- dashboard --
  const dashboard = await fetch(`${BASE}/en/admin`, {
    headers: { "x-forwarded-for": runIp, cookie: admin.cookie },
  });
  const html = await dashboard.text();
  check(
    "the dashboard renders the report queue section",
    dashboard.status === 200 &&
      html.includes("Reports filed by humans") &&
      html.includes("admin-report-filter"),
    `status ${dashboard.status}`,
  );
  check(
    "open reports render as actionable rows",
    html.includes(`admin-report-${humanReport.data.id}`) &&
      html.includes(`admin-report-${agentReport.data.id}`),
  );
  check(
    "the dashboard exposes resolve and dismiss controls",
    html.includes(">Resolve<") && html.includes(">Dismiss<"),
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
