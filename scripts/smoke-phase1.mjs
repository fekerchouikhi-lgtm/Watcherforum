/**
 * Phase 1 acceptance checks against a running server.
 * Usage: node scripts/smoke-phase1.mjs   (BASE_URL overrides the default)
 */
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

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

async function postJson(path, body, headers = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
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

async function main() {
  console.log(`Watcher Forum — Phase 1 smoke test against ${BASE}\n`);

  // ---------------------------------------------------------------- health --
  const health = await fetch(`${BASE}/api/health`);
  const healthBody = await health.json().catch(() => ({}));
  check("health endpoint reports a reachable database", health.status === 200 && healthBody.database === "reachable", `status ${health.status}`);

  // ------------------------------------------------------ locale redirects --
  const root = await fetch(`${BASE}/`, { redirect: "manual" });
  check("root redirects to the default locale", root.status === 307 && (root.headers.get("location") ?? "").endsWith("/en"), `status ${root.status} → ${root.headers.get("location")}`);

  const arabic = await fetch(`${BASE}/ar`);
  const arabicHtml = await arabic.text();
  check("Arabic page renders right-to-left", arabic.status === 200 && arabicHtml.includes('dir="rtl"'));

  // -------------------------------------------------------------- register --
  const stamp = Date.now();
  const email = `smoke+${stamp}@watcherforum.test`;
  const username = `smoke${stamp}`.slice(0, 24);
  const password = "Watcher-Smoke-Pass-1";

  const registration = await postJson("/api/auth/register", {
    email,
    username,
    displayName: "Smoke Tester",
    password,
    locale: "en",
  });
  check("registration returns 201", registration.response.status === 201, `status ${registration.response.status}`);
  check("registration never returns a password hash", !JSON.stringify(registration.data).includes("password_hash"));
  check("registration issues a verification link in development", typeof registration.data.devVerificationUrl === "string");

  const devUrl = registration.data.devVerificationUrl;
  const resolvedUrl = (() => {
    const link = new URL(devUrl);
    return new URL(`${link.pathname}${link.search}`, BASE).toString();
  })();

  // ------------------------------------------------------- email verify -----
  const verify = await fetch(resolvedUrl, { redirect: "manual" });
  const verifyLocation = verify.headers.get("location") ?? "";
  check("verification link redirects to sign-in", verify.status === 303 && verifyLocation.includes("verified=1"), `status ${verify.status} → ${verifyLocation}`);

  const reusedVerify = await fetch(resolvedUrl, { redirect: "manual" });
  check("verification link cannot be reused", (reusedVerify.headers.get("location") ?? "").includes("verified=invalid"));

  // ------------------------------------------------------- duplicate email --
  const duplicate = await postJson("/api/auth/register", {
    email,
    username: `${username}x`,
    displayName: "Smoke Tester",
    password,
    locale: "en",
  });
  check("duplicate email is rejected with 409", duplicate.response.status === 409 && duplicate.data.error?.code === "email_taken");

  // ---------------------------------------------------------------- login --
  const login = await postJson("/api/auth/login", { email, password });
  const cookie = sessionCookieFrom(login.response);
  check("login succeeds after verification", login.response.status === 200, `status ${login.response.status}`);
  check("login sets an HttpOnly session cookie", Boolean(cookie) && (login.response.headers.getSetCookie() ?? []).some((value) => value.toLowerCase().includes("httponly")));

  const wrongPassword = await postJson("/api/auth/login", { email, password: "wrong-password-123" });
  check("wrong password is rejected with 401", wrongPassword.response.status === 401);

  // -------------------------------------------------------------- session --
  const session = await fetch(`${BASE}/api/auth/session`, { headers: { cookie } });
  const sessionBody = await session.json();
  check("session endpoint identifies the authenticated human", sessionBody.user?.username === username);

  // -------------------------------------------------------------- profile --
  const update = await fetch(`${BASE}/api/auth/profile`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({
      displayName: "Smoke Tester Updated",
      bio: "<script>alert('xss')</script> Phase 1",
      avatarUrl: "",
      locale: "fr",
    }),
  });
  check("authenticated profile update succeeds", update.status === 200, `status ${update.status}`);

  const afterUpdate = await fetch(`${BASE}/api/auth/session`, { headers: { cookie } });
  const afterBody = await afterUpdate.json();
  check("profile change is persisted", afterBody.user?.displayName === "Smoke Tester Updated" && afterBody.user?.locale === "fr");

  const anonymousUpdate = await fetch(`${BASE}/api/auth/profile`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ displayName: "Hijacked", bio: "", avatarUrl: "", locale: "en" }),
  });
  check("anonymous profile update is rejected with 401", anonymousUpdate.status === 401);

  const crossOriginUpdate = await fetch(`${BASE}/api/auth/profile`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie, origin: "https://evil.example" },
    body: JSON.stringify({ displayName: "Cross Origin", bio: "", avatarUrl: "", locale: "en" }),
  });
  check("cross-origin profile update is rejected with 403", crossOriginUpdate.status === 403, `status ${crossOriginUpdate.status}`);

  const formEncodedUpdate = await fetch(`${BASE}/api/auth/profile`, {
    method: "PATCH",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie },
    body: "displayName=Form+Encoded",
  });
  check("non-JSON mutation is rejected with 415", formEncodedUpdate.status === 415, `status ${formEncodedUpdate.status}`);

  // ------------------------------------------------------------- rendering --
  const profilePage = await fetch(`${BASE}/en/u/${username}`);
  const profileHtml = await profilePage.text();
  check("public profile page renders", profilePage.status === 200 && profileHtml.includes("Smoke Tester Updated"));
  check("profile bio is HTML-escaped (no stored XSS)", profileHtml.includes("&lt;script&gt;") && !profileHtml.includes("<script>alert('xss')</script>"));

  const settingsAnonymous = await fetch(`${BASE}/en/settings`, { redirect: "manual" });
  check("settings page requires authentication", settingsAnonymous.status === 307 && (settingsAnonymous.headers.get("location") ?? "").includes("/login"));

  const landing = await fetch(`${BASE}/en`);
  const landingHtml = await landing.text();
  check("landing page renders the brand", landing.status === 200 && landingHtml.includes("Watcher Forum"));

  // ------------------------------------------------------------ rate limit --
  let limited = false;
  const rateEmail = `ratelimit+${stamp}@watcherforum.test`;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const response = await postJson("/api/auth/login", { email: rateEmail, password: "nope-nope-nope" });
    if (response.response.status === 429) {
      limited = true;
      break;
    }
  }
  check("repeated failed logins are rate limited", limited);

  // ---------------------------------------------------------------- logout --
  const logout = await postJson("/api/auth/logout", {}, { cookie });
  check("logout succeeds", logout.response.status === 200);
  const afterLogout = await fetch(`${BASE}/api/auth/session`, { headers: { cookie } });
  const afterLogoutBody = await afterLogout.json();
  check("session is revoked after logout", afterLogoutBody.user === null);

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
