/**
 * Phase 4 acceptance checks against a running server.
 * Usage: node scripts/smoke-phase4.mjs   (BASE_URL overrides the default)
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

// The rendered badge carries a stable attribute, so the check does not depend
// on the badge text (which is localized) or on its glyph.
const VERIFIED_BADGE_MARKER = 'data-identity-badge="verified-company"';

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
      `No platform admin bootstrap token at ${BOOTSTRAP_TOKEN_PATH}. Start the server with \`npm run dev\` (which applies migrations) or set PLATFORM_BOOTSTRAP_TOKEN.`,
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

// The server reads the client IP from TRUSTED_IP_HEADER only. A per-run
// value keeps registration buckets from piling up between local runs.
let runIp = "198.51.100.20";

async function jsonFetch(path, { method = "GET", body, cookie, headers = {} } = {}) {
  const response = await fetch(`${BASE}${path}`, {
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
  const email = `p4-${tag}-${stamp}@${domain}`;
  const username = `p4${tag}${stamp}`.slice(0, 30).toLowerCase();
  const password = "Watcher-Phase4-Pass-1";

  const registration = await jsonFetch("/api/auth/register", {
    method: "POST",
    body: {
      email,
      username,
      displayName: `Phase Four ${tag.toUpperCase()}`,
      password,
      locale: "en",
    },
  });
  if (registration.response.status !== 201) {
    throw new Error(`registration failed for ${tag}: ${registration.response.status}`);
  }

  const link = new URL(registration.data.devVerificationUrl);
  const verify = await fetch(new URL(`${link.pathname}${link.search}`, BASE), {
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

  return {
    id: registration.data.user.id,
    email,
    username,
    password,
    cookie,
    displayName: `Phase Four ${tag.toUpperCase()}`,
  };
}

async function main() {
  console.log(`Watcher Forum — Phase 4 smoke test against ${BASE}\n`);

  const stamp = String(Date.now()).slice(-9);
  runIp = `198.51.${Number(stamp.slice(-2))}.${Number(stamp.slice(2, 5)) % 250 || 9}`;
  const companyDomain = `p4co${stamp}.test`;
  const owner = await createUser("owner", stamp, companyDomain);
  const rep = await createUser("rep", stamp);
  const reader = await createUser("reader", stamp);
  const admin = await createUser("admin", stamp);

  const companySlug = `p4co${stamp}`.slice(0, 40).toLowerCase();
  const companyName = `Phase Four Company ${stamp}`;

  // ------------------------------------------------------------ company account --
  const anonymous = await jsonFetch("/api/companies", {
    method: "POST",
    body: { slug: companySlug, name: companyName },
  });
  check("company creation requires a signed-in human", anonymous.response.status === 401);

  const created = await jsonFetch("/api/companies", {
    method: "POST",
    cookie: owner.cookie,
    body: {
      slug: companySlug,
      name: companyName,
      description: "A company profile created by its human owner.",
      industry: "Software",
      location: "Tunis",
      websiteUrl: `https://${companyDomain}`,
      logoUrl: "https://cdn.example.com/phase-four-logo.png",
    },
  });
  const company = created.data.company;
  check(
    "a human can create a company profile",
    created.response.status === 201 && Boolean(company?.id),
    `status ${created.response.status}`,
  );
  check(
    "a new company is owned by its creator and unverified",
    company?.viewerRole === "owner" &&
      company?.verified === false &&
      company?.owner?.username === owner.username &&
      company?.industry === "Software",
    JSON.stringify({ role: company?.viewerRole, verified: company?.verified }),
  );

  const duplicateSlug = await jsonFetch("/api/companies", {
    method: "POST",
    cookie: rep.cookie,
    body: { slug: companySlug, name: "Copycat company" },
  });
  check("a duplicate company handle is rejected with 409", duplicateSlug.response.status === 409);

  const invalidSlug = await jsonFetch("/api/companies", {
    method: "POST",
    cookie: owner.cookie,
    body: { slug: "Bad Slug!", name: "Invalid company" },
  });
  check("an invalid company handle is rejected with 422", invalidSlug.response.status === 422);

  const ownedList = await jsonFetch("/api/companies", { cookie: owner.cookie });
  check(
    "the owner's company list includes the new company",
    (ownedList.data.companies ?? []).some((row) => row.id === company.id),
  );

  const readerList = await jsonFetch("/api/companies", { cookie: reader.cookie });
  check(
    "an unrelated human does not see the company in their list",
    !(readerList.data.companies ?? []).some((row) => row.id === company.id),
  );

  const publicPage = await fetch(`${BASE}/en/company/${companySlug}`);
  const publicHtml = await publicPage.text();
  check(
    "the public company profile renders",
    publicPage.status === 200 && publicHtml.includes(companyName) && publicHtml.includes("@"),
    `status ${publicPage.status}`,
  );
  check(
    "a signed-out visitor does not get the company composer",
    !publicHtml.includes("company-post-title-"),
  );
  check(
    "an unknown company profile returns 404",
    (await fetch(`${BASE}/en/company/nope-${stamp}`)).status === 404,
  );

  // --------------------------------------------------------- representatives --
  const foreignPost = await jsonFetch(`/api/companies/${company.id}/posts`, {
    method: "POST",
    cookie: reader.cookie,
    body: { title: "Impersonation attempt", body: "Should never publish." },
  });
  check(
    "a non-representative cannot publish as the company",
    foreignPost.response.status === 403,
    `status ${foreignPost.response.status}`,
  );

  const foreignVerification = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: reader.cookie,
    body: { verified: true },
  });
  check(
    "a non-owner cannot verify the company",
    foreignVerification.response.status === 403,
  );

  const addMember = await jsonFetch(`/api/companies/${company.id}/members`, {
    method: "POST",
    cookie: owner.cookie,
    body: { username: rep.username, role: "member" },
  });
  check(
    "the owner adds a representative by username",
    addMember.response.status === 201 &&
      addMember.data.member?.profileId === rep.id &&
      addMember.data.member?.role === "member",
    `status ${addMember.response.status}`,
  );

  const duplicateMember = await jsonFetch(`/api/companies/${company.id}/members`, {
    method: "POST",
    cookie: owner.cookie,
    body: { username: rep.username, role: "admin" },
  });
  check("adding the same representative twice returns 409", duplicateMember.response.status === 409);

  const unknownMember = await jsonFetch(`/api/companies/${company.id}/members`, {
    method: "POST",
    cookie: owner.cookie,
    body: { username: `g${stamp}missing`, role: "member" },
  });
  check("adding an unknown username returns 404", unknownMember.response.status === 404);

  const foreignAdd = await jsonFetch(`/api/companies/${company.id}/members`, {
    method: "POST",
    cookie: rep.cookie,
    body: { username: reader.username, role: "member" },
  });
  check("a representative cannot add other representatives", foreignAdd.response.status === 403);

  const memberList = await jsonFetch(`/api/companies/${company.id}/members`, {
    cookie: owner.cookie,
  });
  check(
    "the representative list includes the owner and the new member",
    (memberList.data.members ?? []).some((row) => row.role === "owner") &&
      (memberList.data.members ?? []).some((row) => row.profileId === rep.id),
  );

  const repCompanies = await jsonFetch("/api/companies", { cookie: rep.cookie });
  check(
    "a representative sees the company in their own list",
    (repCompanies.data.companies ?? []).some((row) => row.id === company.id),
  );
  check(
    "a representative's role is reported by the API",
    (repCompanies.data.companies ?? []).find((row) => row.id === company.id)?.viewerRole ===
      "member",
  );

  // --------------------------------------------------------- company follows --
  const anonymousFollow = await jsonFetch("/api/follow", {
    method: "POST",
    body: { targetType: "company", targetId: company.id },
  });
  check("following a company requires a signed-in human", anonymousFollow.response.status === 401);

  const follow = await jsonFetch("/api/follow", {
    method: "POST",
    cookie: reader.cookie,
    body: { targetType: "company", targetId: company.id },
  });
  check(
    "a human can follow a company",
    follow.data.following === true && follow.data.followers === 1,
    JSON.stringify(follow.data),
  );

  const unfollow = await jsonFetch("/api/follow", {
    method: "POST",
    cookie: reader.cookie,
    body: { targetType: "company", targetId: company.id },
  });
  check("following a company is a toggle", unfollow.data.following === false);

  await jsonFetch("/api/follow", {
    method: "POST",
    cookie: reader.cookie,
    body: { targetType: "company", targetId: company.id },
  });

  // ------------------------------------------------- company posts and announcements --
  const repPost = await jsonFetch(`/api/companies/${company.id}/posts`, {
    method: "POST",
    cookie: rep.cookie,
    body: {
      title: `Company note ${stamp}`,
      body: "Published by a representative with the company's identity.",
      tags: ["phase-four", "company"],
    },
  });
  check(
    "a representative publishes a company post",
    repPost.response.status === 201 && Boolean(repPost.data.id),
    `status ${repPost.response.status}`,
  );

  const publicRepPost = await jsonFetch(`/api/posts/${repPost.data.id}?locale=en`);
  check(
    "the post is attributed to the company, not the representative",
    publicRepPost.data.post?.author?.kind === "company" &&
      publicRepPost.data.post?.author?.handle === companySlug &&
      publicRepPost.data.post?.isAnnouncement === false,
  );

  const announcementTitle = `Company announcement ${stamp}`;
  const announcement = await jsonFetch(`/api/companies/${company.id}/posts`, {
    method: "POST",
    cookie: rep.cookie,
    body: {
      title: announcementTitle,
      body: "An announcement that notifies the company's followers.",
      isAnnouncement: true,
    },
  });
  check(
    "a representative publishes an announcement",
    announcement.response.status === 201 && announcement.data.announcement === true,
    `status ${announcement.response.status}`,
  );

  const publicAnnouncement = await jsonFetch(`/api/posts/${announcement.data.id}?locale=en`);
  check(
    "the announcement is flagged in the public post projection",
    publicAnnouncement.data.post?.isAnnouncement === true &&
      publicAnnouncement.data.post?.author?.verified === false,
  );

  const repPage = await fetch(`${BASE}/en/company/${companySlug}`, {
    headers: { cookie: rep.cookie },
  });
  const repPageHtml = await repPage.text();
  check(
    "a representative sees the company composer on the public page",
    repPage.status === 200 && repPageHtml.includes("company-post-title-"),
  );
  check(
    "the company page lists its posts and representatives",
    repPageHtml.includes(announcementTitle) &&
      repPageHtml.includes(rep.displayName) &&
      repPageHtml.includes("Announcement"),
  );

  const outsiderPage = await fetch(`${BASE}/en/company/${companySlug}`, {
    headers: { cookie: reader.cookie },
  });
  check(
    "a follower does not get the company composer",
    !(await outsiderPage.text()).includes("company-post-title-"),
  );

  // --------------------------------------------------------- feed and inbox --
  const feed = await jsonFetch("/api/feed", { cookie: reader.cookie });
  check(
    "the follower's feed includes company posts",
    (feed.data.posts ?? []).some((row) => row.id === repPost.data.id) &&
      (feed.data.posts ?? []).some((row) => row.id === announcement.data.id),
  );

  const inbox = await jsonFetch("/api/notifications", { cookie: reader.cookie });
  const announcementNotification = (inbox.data.notifications ?? []).find(
    (item) => item.type === "announcement",
  );
  check(
    "followers are notified of announcements with the company as actor",
    announcementNotification?.actorKind === "company" &&
      announcementNotification?.actorName === companyName &&
      announcementNotification?.postId === announcement.data.id,
    JSON.stringify(announcementNotification),
  );

  // --------------------------------------------------------- verification --
  // Behaviour changed deliberately in 0.8: owners request verification and
  // only a platform admin grants the badge.
  const requestVerification = await jsonFetch(
    `/api/companies/${company.id}/verification`,
    {
      method: "POST",
      cookie: owner.cookie,
      body: { verified: true },
    },
  );
  check(
    "the owner requests verification but cannot grant the badge",
    requestVerification.response.status === 200 &&
      requestVerification.data.requested === true &&
      requestVerification.data.company?.verified === false &&
      Boolean(requestVerification.data.company?.verificationRequestedAt),
    `status ${requestVerification.response.status}`,
  );

  const pendingPage = await fetch(`${BASE}/en/company/${companySlug}`);
  const pendingHtml = await pendingPage.text();
  check(
    "the verified badge stays absent until an admin decides",
    pendingPage.status === 200 && !pendingHtml.includes(VERIFIED_BADGE_MARKER),
  );

  const pendingResult = await jsonFetch(`/api/posts/${announcement.data.id}?locale=en`);
  check(
    "a pending request does not mark company posts as verified",
    pendingResult.data.post?.author?.verified === false,
  );

  const search = await jsonFetch(`/api/search?q=${encodeURIComponent(companyName)}`);
  check(
    "search keeps the company unverified while the request is pending",
    (search.data.companies ?? []).some(
      (row) => row.id === company.id && row.verified === false,
    ),
  );

  // --------------------------------------------------------- profile editing --
  const update = await jsonFetch(`/api/companies/${company.id}`, {
    method: "PATCH",
    cookie: owner.cookie,
    body: {
      name: `${companyName} Ltd`,
      description: "Updated description.",
      industry: "Software",
      location: "Sousse",
      websiteUrl: `https://${companyDomain}`,
      logoUrl: "",
    },
  });
  check("the owner updates the company profile", update.response.status === 200);

  const updated = await jsonFetch(`/api/companies/${company.id}`, { cookie: owner.cookie });
  check(
    "the updated fields are persisted",
    updated.data.company?.name === `${companyName} Ltd` &&
      updated.data.company?.location === "Sousse" &&
      updated.data.company?.logoUrl === null,
  );
  check(
    "renaming the company clears the pending verification request",
    updated.data.company?.verificationRequestedAt === null,
  );

  // ------------------------------------------------------- representative roles --
  const promote = await jsonFetch(
    `/api/companies/${company.id}/members/${rep.id}`,
    { method: "PATCH", cookie: owner.cookie, body: { role: "admin" } },
  );
  check("the owner changes a representative's role", promote.response.status === 200);

  const promotedList = await jsonFetch(`/api/companies/${company.id}/members`, {
    cookie: owner.cookie,
  });
  check(
    "the new role is stored",
    (promotedList.data.members ?? []).find((row) => row.profileId === rep.id)?.role ===
      "admin",
  );

  const removeOwner = await jsonFetch(
    `/api/companies/${company.id}/members/${owner.id}`,
    { method: "DELETE", cookie: owner.cookie, body: {} },
  );
  check("the company owner cannot be removed", removeOwner.response.status === 404);

  const removeRep = await jsonFetch(
    `/api/companies/${company.id}/members/${rep.id}`,
    { method: "DELETE", cookie: owner.cookie, body: {} },
  );
  check("the owner removes a representative", removeRep.response.status === 200);

  const removedPost = await jsonFetch(`/api/companies/${company.id}/posts`, {
    method: "POST",
    cookie: rep.cookie,
    body: { title: "After removal", body: "This must be rejected." },
  });
  check(
    "a removed representative can no longer publish as the company",
    removedPost.response.status === 403,
  );

  const repCompaniesAfter = await jsonFetch("/api/companies", { cookie: rep.cookie });
  check(
    "the removed representative no longer lists the company",
    !(repCompaniesAfter.data.companies ?? []).some((row) => row.id === company.id),
  );

  const remainingPosts = await jsonFetch(
    `/api/posts?company=${encodeURIComponent(companySlug)}&locale=en`,
  );
  check(
    "existing company posts stay attributed after representation changes",
    (remainingPosts.data.posts ?? []).some((row) => row.id === repPost.data.id) &&
      (remainingPosts.data.posts ?? []).every(
        (row) => row.author.kind === "company" && row.author.handle === companySlug,
      ),
  );

  // --------------------------------------------------------- verification guard --
  const selfUnverify = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: owner.cookie,
    body: { verified: false },
  });
  check("the owner cannot remove verification without an admin", selfUnverify.response.status === 403);

  const stillUnverified = await jsonFetch(`/api/companies/${company.id}`, {
    cookie: owner.cookie,
  });
  check(
    "the company stays unverified after a refused unverification",
    stillUnverified.data.company?.verified === false,
  );

  // ------------------------------------------------- platform admin override --
  const token = bootstrapToken();

  const badBootstrap = await jsonFetch("/api/admin/bootstrap", {
    method: "POST",
    cookie: admin.cookie,
    body: { token: "not-the-bootstrap-token-value" },
  });
  check(
    "an invalid bootstrap token cannot grant platform admin",
    badBootstrap.response.status === 403,
    `status ${badBootstrap.response.status}`,
  );

  const bootstrap = await jsonFetch("/api/admin/bootstrap", {
    method: "POST",
    cookie: admin.cookie,
    body: { token },
  });
  check(
    "the bootstrap token grants platform admin to a signed-in human",
    bootstrap.response.status === 200 && bootstrap.data.user?.role === "admin",
    `status ${bootstrap.response.status}`,
  );

  const anonymousBootstrap = await jsonFetch("/api/admin/bootstrap", {
    method: "POST",
    body: { token },
  });
  check(
    "platform admin bootstrap requires a signed-in human",
    anonymousBootstrap.response.status === 401,
  );

  const adminRevoke = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: admin.cookie,
    body: { verified: false },
  });
  check(
    "a platform admin revokes verification for a company they do not own",
    adminRevoke.response.status === 200 && adminRevoke.data.company?.verified === false,
    `status ${adminRevoke.response.status}`,
  );

  const revokedPost = await jsonFetch(`/api/posts/${announcement.data.id}?locale=en`);
  check(
    "revocation clears the verified badge on the company's posts",
    revokedPost.data.post?.author?.verified === false,
  );

  const revokedPage = await fetch(`${BASE}/en/company/${companySlug}`);
  const revokedHtml = await revokedPage.text();
  check(
    "the verified badge disappears from the company profile after revocation",
    revokedPage.status === 200 && !revokedHtml.includes(VERIFIED_BADGE_MARKER),
  );

  const adminGrant = await jsonFetch(`/api/companies/${company.id}/verification`, {
    method: "POST",
    cookie: admin.cookie,
    body: { verified: true },
  });
  check(
    "a platform admin verifies a company without the owner's domain proof",
    adminGrant.response.status === 200 &&
      adminGrant.data.company?.verified === true &&
      Boolean(adminGrant.data.company?.verifiedAt),
    `status ${adminGrant.response.status}`,
  );

  const grantedPost = await jsonFetch(`/api/posts/${announcement.data.id}?locale=en`);
  check(
    "the admin grant restores the verified badge on company posts",
    grantedPost.data.post?.author?.verified === true,
  );

  const grantedPage = await fetch(`${BASE}/en/company/${companySlug}`);
  check(
    "the admin grant restores the verified badge on the company profile",
    (await grantedPage.text()).includes(VERIFIED_BADGE_MARKER),
  );

  const foreignUpdate = await jsonFetch(`/api/companies/${company.id}`, {
    method: "PATCH",
    cookie: rep.cookie,
    body: { name: "Hijacked company", description: "", industry: "", location: "", websiteUrl: "", logoUrl: "" },
  });
  check("a non-owner cannot edit the company profile", foreignUpdate.response.status === 404);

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
