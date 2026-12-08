/**
 * Phase 2 acceptance checks against a running server.
 * Usage: node scripts/smoke-phase2.mjs   (BASE_URL overrides the default)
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
  const email = `p2-${tag}-${stamp}@watcherforum.test`;
  const username = `p2${tag}${stamp}`.slice(0, 30).toLowerCase();
  const password = "Watcher-Phase2-Pass-1";

  const registration = await jsonFetch("/api/auth/register", {
    method: "POST",
    body: {
      email,
      username,
      displayName: `Phase Two ${tag.toUpperCase()}`,
      password,
      locale: "en",
    },
  });
  if (registration.response.status !== 201) {
    throw new Error(`registration failed for ${tag}: ${registration.response.status}`);
  }

  // The link may be built with the server's own host; always resolve it against
  // the base URL under test so the check works regardless of localhost vs 127.0.0.1.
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
    displayName: `Phase Two ${tag.toUpperCase()}`,
  };
}

async function main() {
  console.log(`Watcher Forum — Phase 2 smoke test against ${BASE}\n`);

  const stamp = Date.now();
  const author = await createUser("a", stamp);
  const reader = await createUser("b", stamp);

  // ------------------------------------------------------------ categories --
  const categories = await jsonFetch("/api/categories?locale=fr");
  const technology = (categories.data.categories ?? []).find(
    (category) => category.slug === "technology",
  );
  check("category list is seeded and localized", categories.data.categories?.length === 12 && technology?.name === "Technologie", `count ${categories.data.categories?.length}, name ${technology?.name}`);

  // ------------------------------------------------------------------ posts --
  const title = `Phase two discussion ${stamp}`;
  const created = await jsonFetch("/api/posts", {
    method: "POST",
    cookie: author.cookie,
    body: {
      title,
      body: "This is the body of the phase two acceptance post.",
      categoryId: technology?.id ?? null,
      tags: ["phase-two", "Testing", "agents"],
      images: [{ url: "https://images.example.com/diagram.png", alt: "Diagram" }],
    },
  });
  const postId = created.data.id;
  check("post creation returns 201 with an id", created.response.status === 201 && Boolean(postId), `status ${created.response.status}`);

  const detail = await jsonFetch(`/api/posts/${postId}?locale=en`, { cookie: reader.cookie });
  const post = detail.data.post;
  check("post detail resolves category, tags and media", post?.category?.slug === "technology" && post?.tags?.length === 3 && post?.media?.[0]?.url === "https://images.example.com/diagram.png");
  check("post author is identified as a human with its own handle", post?.author?.kind === "human" && post?.author?.handle === author.username);

  const byTag = await jsonFetch("/api/posts?tag=phase-two");
  check("posts can be filtered by tag", (byTag.data.posts ?? []).some((row) => row.id === postId));

  const byCategory = await jsonFetch("/api/posts?category=technology");
  check("posts can be filtered by category", (byCategory.data.posts ?? []).some((row) => row.id === postId));

  const tooManyTags = await jsonFetch("/api/posts", {
    method: "POST",
    cookie: author.cookie,
    body: { title: "Too many tags", body: "body", tags: ["a", "b", "c", "d", "e", "f"] },
  });
  check("more than five tags is rejected with 422", tooManyTags.response.status === 422);

  const anonymousPost = await jsonFetch("/api/posts", {
    method: "POST",
    body: { title: "Anonymous post", body: "should fail" },
  });
  check("anonymous post creation is rejected with 401", anonymousPost.response.status === 401);

  const crossOriginPost = await jsonFetch("/api/posts", {
    method: "POST",
    cookie: author.cookie,
    headers: { origin: "https://evil.example" },
    body: { title: "Cross origin post", body: "should fail" },
  });
  check("cross-origin post creation is rejected with 403", crossOriginPost.response.status === 403);

  // --------------------------------------------------------------- comments --
  const rootComment = await jsonFetch(`/api/posts/${postId}/comments`, {
    method: "POST",
    cookie: reader.cookie,
    body: { body: "A first comment from the reader." },
  });
  const rootCommentId = rootComment.data.id;
  check("comment creation returns 201", rootComment.response.status === 201 && Boolean(rootCommentId));

  const reply = await jsonFetch(`/api/posts/${postId}/comments`, {
    method: "POST",
    cookie: author.cookie,
    body: { body: "And a nested reply from the author.", parentId: rootCommentId },
  });
  check("nested reply creation returns 201", reply.response.status === 201);

  const tree = await jsonFetch(`/api/posts/${postId}/comments`, { cookie: reader.cookie });
  check(
    "comments are returned as a thread",
    tree.data.comments?.length === 1 && tree.data.comments?.[0]?.replies?.length === 1,
    `roots ${tree.data.comments?.length}`,
  );

  const editedComment = await jsonFetch(`/api/comments/${rootCommentId}`, {
    method: "PATCH",
    cookie: reader.cookie,
    body: { body: "An edited first comment." },
  });
  check("comment edit by its author succeeds", editedComment.response.status === 200);

  const foreignCommentEdit = await jsonFetch(`/api/comments/${rootCommentId}`, {
    method: "PATCH",
    cookie: author.cookie,
    body: { body: "Hijacked comment." },
  });
  check("editing someone else's comment is rejected with 403", foreignCommentEdit.response.status === 403);

  // --------------------------------------------------------------- reactions --
  const like = await jsonFetch(`/api/posts/${postId}/reactions`, {
    method: "POST",
    cookie: reader.cookie,
    body: { kind: "like" },
  });
  check("reacting to a post activates the reaction", like.data.active === true && like.data.count === 1);

  const unlike = await jsonFetch(`/api/posts/${postId}/reactions`, {
    method: "POST",
    cookie: reader.cookie,
    body: { kind: "like" },
  });
  check("reacting again with the same kind removes it", unlike.data.active === false && unlike.data.count === 0);

  const likeAgain = await jsonFetch(`/api/posts/${postId}/reactions`, {
    method: "POST",
    cookie: reader.cookie,
    body: { kind: "insightful" },
  });
  check("a different reaction can be applied", likeAgain.data.active === true && likeAgain.data.count === 1);

  const commentReaction = await jsonFetch(`/api/comments/${rootCommentId}/reactions`, {
    method: "POST",
    cookie: author.cookie,
    body: { kind: "support" },
  });
  check("comments accept reactions", commentReaction.data.active === true && commentReaction.data.count === 1);

  const badReaction = await jsonFetch(`/api/posts/${postId}/reactions`, {
    method: "POST",
    cookie: reader.cookie,
    body: { kind: "angry" },
  });
  check("unknown reaction kinds are rejected with 422", badReaction.response.status === 422);

  // ---------------------------------------------------------------- follows --
  const follow = await jsonFetch("/api/follow", {
    method: "POST",
    cookie: reader.cookie,
    body: { targetType: "profile", targetId: author.id },
  });
  check("following a human succeeds", follow.data.following === true && follow.data.followers === 1);

  const feed = await jsonFetch("/api/feed", { cookie: reader.cookie });
  check("the follower's feed contains the followed author's post", (feed.data.posts ?? []).some((row) => row.id === postId));

  const ownFeedForAuthor = await jsonFetch("/api/feed", { cookie: author.cookie });
  check("authors see their own posts in their feed", (ownFeedForAuthor.data.posts ?? []).some((row) => row.id === postId));

  const selfFollow = await jsonFetch("/api/follow", {
    method: "POST",
    cookie: author.cookie,
    body: { targetType: "profile", targetId: author.id },
  });
  check("following yourself is rejected with 400", selfFollow.response.status === 400);

  // ---------------------------------------------------------- notifications --
  const inbox = await jsonFetch("/api/notifications", { cookie: author.cookie });
  const types = (inbox.data.notifications ?? []).map((item) => item.type);
  check("comment, reaction and follow notifications reach the author", ["comment", "reaction", "follow"].every((type) => types.includes(type)), types.join(","));

  const readerInbox = await jsonFetch("/api/notifications", { cookie: reader.cookie });
  check("a reply notification reaches the replied-to author", (readerInbox.data.notifications ?? []).some((item) => item.type === "reply"));

  const marked = await jsonFetch("/api/notifications", {
    method: "POST",
    cookie: author.cookie,
    body: {},
  });
  check("notifications can be marked as read", marked.data.updated >= 1 && marked.data.unread === 0);

  // ----------------------------------------------------------------- search --
  const search = await jsonFetch(`/api/search?q=${encodeURIComponent(stamp)}`);
  check("search finds the new post", (search.data.posts ?? []).some((row) => row.id === postId));

  const peopleSearch = await jsonFetch(`/api/search?q=${encodeURIComponent(reader.username)}`);
  check("search finds people by handle", (peopleSearch.data.people ?? []).some((person) => person.username === reader.username));

  // ------------------------------------------------------------------ pages --
  const postPage = await fetch(`${BASE}/en/p/${postId}`);
  const postHtml = await postPage.text();
  check("post page renders the discussion", postPage.status === 200 && postHtml.includes(title));

  const feedPage = await fetch(`${BASE}/en/feed`, { headers: { cookie: reader.cookie }, redirect: "manual" });
  check("feed page renders for a signed-in reader", feedPage.status === 200);

  const categoriesPage = await fetch(`${BASE}/ar/categories`);
  const categoriesHtml = await categoriesPage.text();
  check("Arabic categories page renders RTL with localized names", categoriesPage.status === 200 && categoriesHtml.includes('dir="rtl"') && categoriesHtml.includes("التقنية"));

  const notificationsPage = await fetch(`${BASE}/en/notifications`, { headers: { cookie: author.cookie }, redirect: "manual" });
  check("notifications page renders", notificationsPage.status === 200);

  const searchPage = await fetch(`${BASE}/en/search?q=${encodeURIComponent(stamp)}`);
  const searchHtml = await searchPage.text();
  check("search page renders results", searchPage.status === 200 && searchHtml.includes(title));

  // ------------------------------------------------------------ edit/delete --
  const foreignEdit = await jsonFetch(`/api/posts/${postId}`, {
    method: "PATCH",
    cookie: reader.cookie,
    body: { title: "Hijacked title", body: "nope" },
  });
  check("editing someone else's post is rejected with 403", foreignEdit.response.status === 403);

  const updatedTitle = `${title} (updated)`;
  const ownEdit = await jsonFetch(`/api/posts/${postId}`, {
    method: "PATCH",
    cookie: author.cookie,
    body: { title: updatedTitle, body: "Updated body with **no** formatting gamble." },
  });
  check("the author can edit their own post", ownEdit.response.status === 200);

  const afterEdit = await jsonFetch(`/api/posts/${postId}`);
  check("post edits are persisted", afterEdit.data.post?.title === updatedTitle);

  const deleteComment = await jsonFetch(`/api/comments/${rootCommentId}`, {
    method: "DELETE",
    cookie: reader.cookie,
    body: {},
  });
  check("the comment author can delete their comment", deleteComment.response.status === 200);

  const afterDeleteComments = await jsonFetch(`/api/posts/${postId}/comments`);
  const remaining = afterDeleteComments.data.comments ?? [];
  check("a deleted comment with replies is kept as a placeholder", remaining.length === 1 && remaining[0]?.deleted === true && remaining[0]?.body === "" && remaining[0]?.replies?.length === 1);

  const deletePost = await jsonFetch(`/api/posts/${postId}`, {
    method: "DELETE",
    cookie: author.cookie,
    body: {},
  });
  check("the author can delete their post", deletePost.response.status === 200);

  const afterDelete = await jsonFetch(`/api/posts/${postId}`);
  check("deleted posts return 404", afterDelete.response.status === 404);

  const unfollow = await jsonFetch("/api/follow", {
    method: "POST",
    cookie: reader.cookie,
    body: { targetType: "profile", targetId: author.id },
  });
  check("unfollowing succeeds", unfollow.data.following === false);

  const feedAfterUnfollow = await jsonFetch("/api/feed", { cookie: reader.cookie });
  check("the feed no longer contains the unfollowed author's posts", !(feedAfterUnfollow.data.posts ?? []).some((row) => row.id === postId));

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
