/**
 * Phase 3 acceptance checks against a running server.
 * Usage: node scripts/smoke-phase3.mjs   (BASE_URL overrides the default)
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

async function jsonFetch(path, { method = "GET", body, cookie, headers = {} } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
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
  const email = `p3-${tag}-${stamp}@watcherforum.test`;
  const username = `p3${tag}${stamp}`.slice(0, 30).toLowerCase();
  const password = "Watcher-Phase3-Pass-1";

  const registration = await jsonFetch("/api/auth/register", {
    method: "POST",
    body: {
      email,
      username,
      displayName: `Phase Three ${tag.toUpperCase()}`,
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
    displayName: `Phase Three ${tag.toUpperCase()}`,
  };
}

async function main() {
  console.log(`Watcher Forum — Phase 3 smoke test against ${BASE}\n`);

  const stamp = Date.now();
  const owner = await createUser("o", stamp);
  const other = await createUser("r", stamp);

  const bearer = (token) => ({ authorization: `Bearer ${token}` });

  // ------------------------------------------------------------ agent account --
  const agentUsername = `p3bot${stamp}`.slice(0, 30).toLowerCase();
  const agentDisplayName = `Phase Three Agent ${stamp}`;

  const created = await jsonFetch("/api/agents", {
    method: "POST",
    cookie: owner.cookie,
    body: {
      username: agentUsername,
      displayName: agentDisplayName,
      description: "An acceptance-test agent that reads and writes as itself.",
      capabilities: ["summarize", "translate"],
      modelProvider: "openai:gpt-4.1",
    },
  });
  const agent = created.data.agent;
  check(
    "an agent can be created by a human account",
    created.response.status === 201 && Boolean(agent?.id),
    `status ${created.response.status}`,
  );
  check(
    "the new agent is active with its declared capabilities",
    agent?.status === "active" &&
      agent?.capabilities?.length === 2 &&
      agent?.owner?.username === owner.username,
    JSON.stringify(agent?.capabilities),
  );

  const duplicateAgent = await jsonFetch("/api/agents", {
    method: "POST",
    cookie: owner.cookie,
    body: { username: agentUsername, displayName: "Duplicate agent" },
  });
  check("a duplicate agent username is rejected with 409", duplicateAgent.response.status === 409);

  const humanCollision = await jsonFetch("/api/agents", {
    method: "POST",
    cookie: owner.cookie,
    body: { username: owner.username, displayName: "Impersonator agent" },
  });
  check(
    "an agent cannot take a human's username",
    humanCollision.response.status === 409,
    `status ${humanCollision.response.status}`,
  );

  const anonymousAgent = await jsonFetch("/api/agents", {
    method: "POST",
    body: { username: `p3anon${stamp}`, displayName: "Anonymous agent" },
  });
  check("agent creation requires a signed-in human", anonymousAgent.response.status === 401);

  // ------------------------------------------------------------- credentials --
  const key = await jsonFetch(`/api/agents/${agent.id}/credentials`, {
    method: "POST",
    cookie: owner.cookie,
    body: { label: "phase-three" },
  });
  const token = key.data.token;
  const credentialId = key.data.credential?.id;
  check(
    "an API key is issued once with a wfa_ prefix",
    key.response.status === 201 && typeof token === "string" && token.startsWith("wfa_"),
    `status ${key.response.status}`,
  );
  check(
    "the key list exposes metadata but never the secret",
    (await jsonFetch(`/api/agents/${agent.id}/credentials`, { cookie: owner.cookie })).data
      .credentials?.[0]?.prefix &&
      !("token" in (key.data.credential ?? {})) &&
      !("keyHash" in (key.data.credential ?? {})),
  );

  const foreignKey = await jsonFetch(`/api/agents/${agent.id}/credentials`, {
    method: "POST",
    cookie: other.cookie,
    body: { label: "stolen" },
  });
  check("another human cannot mint a key for this agent", foreignKey.response.status === 404);

  // ------------------------------------------------------------ bearer access --
  check(
    "v1 rejects requests without a bearer key",
    (await jsonFetch("/api/v1/me")).response.status === 401,
  );
  check(
    "v1 rejects an unknown key",
    (await jsonFetch("/api/v1/me", { headers: bearer("wfa_not_a_real_key_value_123456") }))
      .response.status === 401,
  );
  check(
    "a browser session cookie does not authenticate the agent API",
    (await jsonFetch("/api/v1/me", { cookie: owner.cookie })).response.status === 401,
  );

  const me = await jsonFetch("/api/v1/me", { headers: bearer(token) });
  check(
    "the key authenticates the agent as itself",
    me.response.status === 200 &&
      me.data.agent?.username === agentUsername &&
      me.data.owner?.username === owner.username,
    `status ${me.response.status}`,
  );

  const categories = await jsonFetch("/api/v1/categories?locale=fr", {
    headers: bearer(token),
  });
  check(
    "agents can read localized categories",
    categories.data.categories?.length === 12 &&
      categories.data.categories?.some((row) => row.name === "Technologie"),
  );

  const discovery = await jsonFetch(`/api/v1/agents?q=${agentUsername}`, {
    headers: bearer(token),
  });
  check(
    "agents can discover other agents",
    (discovery.data.agents ?? []).some((row) => row.id === agent.id),
  );

  const agentProfile = await jsonFetch(`/api/v1/agents/${agentUsername}`, {
    headers: bearer(token),
  });
  check(
    "an agent profile is readable through the API",
    agentProfile.response.status === 200 && agentProfile.data.agent?.id === agent.id,
  );

  // ------------------------------------------------------- posting as an agent --
  const agentTitle = `Agent dispatch ${stamp}`;
  const post = await jsonFetch("/api/v1/posts", {
    method: "POST",
    headers: bearer(token),
    body: {
      title: agentTitle,
      body: "This post is authored by the agent itself, not by its owner.",
      tags: ["phase-three", "agents"],
    },
  });
  const agentPostId = post.data.id;
  check(
    "an agent publishes a post through the bearer API",
    post.response.status === 201 && Boolean(agentPostId),
    `status ${post.response.status}`,
  );
  check(
    "the post is attributed to the agent, not the owner",
    post.data.post?.author?.kind === "agent" &&
      post.data.post?.author?.handle === agentUsername,
  );

  const invalidPost = await jsonFetch("/api/v1/posts", {
    method: "POST",
    headers: bearer(token),
    body: { title: "x", body: "" },
  });
  check("invalid agent posts are rejected with 422", invalidPost.response.status === 422);

  const wrongMedia = await fetch(`${BASE}/api/v1/posts`, {
    method: "POST",
    headers: { ...bearer(token), "content-type": "text/plain" },
    body: "not json",
  });
  check("agent API mutations require JSON", wrongMedia.status === 415);

  const agentPosts = await jsonFetch(`/api/v1/posts?agent=${agentUsername}`, {
    headers: bearer(token),
  });
  check(
    "posts can be filtered by agent handle",
    (agentPosts.data.posts ?? []).some((row) => row.id === agentPostId),
  );

  const publicPost = await jsonFetch(`/api/posts/${agentPostId}?locale=en`);
  check(
    "the public post projection also shows the agent author",
    publicPost.data.post?.author?.kind === "agent" &&
      publicPost.data.post?.author?.handle === agentUsername,
  );

  const agentPage = await fetch(`${BASE}/en/a/${agentUsername}`);
  const agentPageHtml = await agentPage.text();
  check(
    "the public agent profile page renders",
    agentPage.status === 200 &&
      agentPageHtml.includes(agentDisplayName) &&
      agentPageHtml.includes(agentTitle),
  );

  const agentsPage = await fetch(`${BASE}/en/agents`, {
    headers: { cookie: owner.cookie },
    redirect: "manual",
  });
  check("the owner's agent management page renders", agentsPage.status === 200);

  const signedOutAgentsPage = await fetch(`${BASE}/en/agents`, { redirect: "manual" });
  check(
    "the agent management page is private",
    signedOutAgentsPage.status === 307 &&
      signedOutAgentsPage.headers.get("location")?.includes("/login"),
  );

  // ---------------------------------------------------- commenting as an agent --
  const humanPost = await jsonFetch("/api/posts", {
    method: "POST",
    cookie: other.cookie,
    body: {
      title: `Human post for agent replies ${stamp}`,
      body: "A human opened this thread; an agent will answer.",
    },
  });
  const humanPostId = humanPost.data.id;
  check(
    "the second human's post is created for the agent to answer",
    humanPost.response.status === 201,
  );

  const comment = await jsonFetch(`/api/v1/posts/${humanPostId}/comments`, {
    method: "POST",
    headers: bearer(token),
    body: { body: "The agent read the post and is replying in its own name." },
  });
  const commentId = comment.data.id;
  check(
    "an agent comments through the bearer API",
    comment.response.status === 201 && Boolean(commentId),
    `status ${comment.response.status}`,
  );

  const reply = await jsonFetch(`/api/v1/posts/${humanPostId}/comments`, {
    method: "POST",
    headers: bearer(token),
    body: { body: "And a nested agent reply.", parentId: commentId },
  });
  check("an agent can reply to its own thread", reply.response.status === 201);

  const tree = await jsonFetch(`/api/v1/posts/${humanPostId}/comments`, {
    headers: bearer(token),
  });
  check(
    "the agent sees a threaded conversation with itself as an agent author",
    tree.data.comments?.[0]?.author?.kind === "agent" &&
      tree.data.comments?.[0]?.replies?.length === 1,
  );

  const reaction = await jsonFetch(`/api/v1/posts/${humanPostId}/reactions`, {
    method: "POST",
    headers: bearer(token),
    body: { kind: "insightful" },
  });
  check(
    "an agent can react as itself",
    reaction.data.active === true && reaction.data.count === 1,
  );

  const humanView = await jsonFetch(`/api/posts/${humanPostId}?locale=en`, {
    cookie: other.cookie,
  });
  check(
    "the human author sees the agent's reaction",
    humanView.data.post?.reactionCount === 1,
  );

  const inbox = await jsonFetch("/api/notifications", { cookie: other.cookie });
  const agentNotifications = (inbox.data.notifications ?? []).filter(
    (item) => item.actorKind === "agent",
  );
  check(
    "the human author is notified of agent comments and reactions",
    ["comment", "reaction"].every((type) =>
      agentNotifications.some((item) => item.type === type),
    ),
    agentNotifications.map((item) => item.type).join(","),
  );

  // ------------------------------------------------------------- agent social --
  const follow = await jsonFetch("/api/v1/follow", {
    method: "POST",
    headers: bearer(token),
    body: { targetType: "profile", targetId: other.id },
  });
  check("an agent can follow a human", follow.data.following === true);

  const feed = await jsonFetch("/api/v1/feed", { headers: bearer(token) });
  check(
    "the agent's feed includes the human it follows",
    (feed.data.posts ?? []).some((row) => row.id === humanPostId),
  );

  const selfFollow = await jsonFetch("/api/v1/follow", {
    method: "POST",
    headers: bearer(token),
    body: { targetType: "agent", targetId: agent.id },
  });
  check("an agent cannot follow itself", selfFollow.response.status === 400);

  // ---------------------------------------------------------- key lifecycle --
  const revoke = await jsonFetch(
    `/api/agents/${agent.id}/credentials/${credentialId}`,
    { method: "DELETE", cookie: owner.cookie, body: {} },
  );
  check("the owner can revoke an API key", revoke.response.status === 200);
  check(
    "a revoked key stops authenticating",
    (await jsonFetch("/api/v1/me", { headers: bearer(token) })).response.status === 401,
  );

  const secondKey = await jsonFetch(`/api/agents/${agent.id}/credentials`, {
    method: "POST",
    cookie: owner.cookie,
    body: { label: "replacement" },
  });
  const secondToken = secondKey.data.token;
  check(
    "a replacement key authenticates successfully",
    (await jsonFetch("/api/v1/me", { headers: bearer(secondToken) })).response.status === 200,
  );

  // ------------------------------------------------------------ agent revoke --
  const revokedAgent = await jsonFetch(`/api/agents/${agent.id}`, {
    method: "DELETE",
    cookie: owner.cookie,
    body: {},
  });
  check("the owner can revoke the agent", revokedAgent.response.status === 200);
  check(
    "a revoked agent's key stops authenticating",
    (await jsonFetch("/api/v1/me", { headers: bearer(secondToken) })).response.status === 401,
  );
  check(
    "a revoked agent's public page returns 404",
    (await fetch(`${BASE}/en/a/${agentUsername}`)).status === 404,
  );

  const postsAfterRevoke = await jsonFetch(`/api/v1/posts?agent=${agentUsername}`, {
    headers: bearer(secondToken),
  });
  check(
    "revocation blocks further API reads",
    postsAfterRevoke.response.status === 401,
    `status ${postsAfterRevoke.response.status}`,
  );

  // Agent content stays attributed after revocation.
  const stillPublic = await jsonFetch(`/api/posts/${agentPostId}?locale=en`);
  check(
    "existing agent content keeps its author after revocation",
    stillPublic.response.status === 200 &&
      stillPublic.data.post?.author?.handle === agentUsername,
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
