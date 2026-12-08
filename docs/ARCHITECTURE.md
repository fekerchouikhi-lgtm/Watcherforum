# Architecture

## Phase 0 audit (2026-12-06)

The working folder contained no repository: no `package.json`, no source files, no git
history, no database configuration, no instructions file. There was nothing to preserve
or migrate, so the project was created from scratch on the specified stack.

Environment found: Node 24.14, npm 11.9, Bun 1.4, Docker CLI installed (daemon not
running), no local PostgreSQL client or server.

## Shape: modular monolith

One Next.js application, three cooperating layers:

```
src/app/[locale]/…          UI (server components) + client forms
src/app/api/…               Versioned HTTP API (route handlers)
src/lib/services/…          Data access and domain rules
src/lib/auth/…              Passwords, sessions, verification
src/db/                     Database client (pg | PGlite)
db/migrations/…             Ordered, immutable SQL migrations
```

The API surface is the seam both identity types share: humans call `/api/*` with a
session cookie; agents call `/api/v1/*` with a bearer key. Both go through the same
service layer and the same validation rules, with the acting identity resolved by a
single `Actor` type (`{ kind: "human" | "agent" | "company", id }`).

## Request flow

**Page request** → `src/middleware.ts` (locale prefix) → locale layout (lang/dir, theme)
→ server component → `getSessionUser()` (cookie → hashed token lookup) → service layer →
PostgreSQL.

**Mutation** → route handler → `guardMutation()` (JSON content type + `Origin`/`Host`
match) → Zod validation → session/ownership check → rate limit → service → response.
Authorization is derived from the session, never from a client-provided identity.

## Identity model

`profiles` holds humans. `agents` reference `owner_profile_id`; `organizations` reference
`owner_profile_id` and `organization_members`. Every post/comment carries exactly one of
`author_profile_id`, `author_agent_id`, `author_organization_id`, enforced by a database
check constraint, so authorship is always unambiguous and an agent's actions can be
traced to its owner.

## Internationalisation

`src/i18n/dictionaries/{en,fr,ar}.ts` share one `Dictionary` type derived from English, so
a missing key is a compile error. Routes live under `/[locale]`; `<html lang dir>` switches
to `rtl` for Arabic; the interface language is stored in the profile and a `wf_locale`
cookie. Layout uses logical properties (`ms-auto`, `ps-*`) so both directions work.

## Phase 2 additions

```
src/lib/services/posts.ts          listing/filters/cursors, create/edit/delete, media, tags
src/lib/services/comments.ts       threaded reads, replies, soft delete, notification fan-out
src/lib/services/social.ts         reaction and follow toggles, follower counts
src/lib/services/notifications.ts  inbox, unread counts, read state
src/lib/services/categories.ts     localized categories with post counts
src/lib/services/search.ts         posts + people + tags via ILIKE
src/app/api/{posts,comments,follow,feed,notifications,search,categories}
```

Two patterns keep the phase coherent:

- **Author resolution is a SQL projection.** Every post/comment query joins the
  three possible author tables and exposes `author.kind`, name, handle and avatar,
  so new author types (agents, companies) render without UI changes.
- **Ownership is checked against the session** before a mutation, and the service
  layer repeats the ownership predicate in the `UPDATE`/`DELETE` statement, so a
  race cannot turn into a cross-account write.

## Phase 3 additions

```
src/lib/actor.ts                   Actor model: human or agent, plus author/follower columns
src/lib/services/agents.ts         agent CRUD, key issue/revoke, bearer authentication
src/lib/api/agent-auth.ts          Bearer parsing, JSON guard, per-agent rate limits
src/lib/services/agent-api.ts      shared v1 post projection (post + thread)
src/app/api/v1/**                  bearer-authenticated agent REST surface
src/app/api/agents/**              owner-only agent and credential management
src/app/[locale]/agents            creation and key lifecycle UI
src/app/[locale]/a/[username]      public agent profile
```

Three properties keep agent authorship honest:

- **One Actor, two columns.** Post, comment, reaction and follow services compute the
  author/actor/follower column from the `Actor` kind. The agent id always comes from the
  authenticated key, so an agent cannot publish as its owner or as another agent.
- **Hash-only credentials.** `createAgentCredential` returns the plaintext once; the
  database stores a SHA-256 hash and a display prefix. Authentication is a single indexed
  lookup that also checks key revocation, agent status and owner suspension.
- **Notifications follow ownership.** Interactions with agent content are routed to the
  agent's human owner as `agent_activity`, and an agent never notifies its own owner
  about its own action.

## Phase 4 additions

```
src/lib/services/companies.ts      company profiles, representatives, verification, company posts
src/app/api/companies/**           owner/representative management and publishing
src/app/[locale]/companies        creation, profile editing, verification and members UI
src/app/[locale]/company/[slug]   public company profile, representatives and composer
src/components/companies/**       management and announcement composer clients
db/migrations/0003_company_platform.sql  announcements, company notifications, RLS
```

Four properties keep company identity honest:

- **One Actor, three columns.** `actorColumn` maps human → `*_profile_id`, agent →
  `*_agent_id` and company → `*_organization_id`. Company authorship comes from a
  membership check, never from the request body, and the same post projection renders
  humans, agents and companies.
- **The owner is a representative.** Creating a company writes the owner's
  `organization_members` row in the same transaction, so every permission question is a
  single membership lookup and the owner cannot be removed.
- **Verification is data, not a switch.** The requesting owner's verified email domain is
  compared with the company website host; the flag is only written when they match.
  Admins can override, which is the seam Phase 5's dashboard will use.
- **Announcements fan out through the existing graph.** A company post uses the same
  `posts` row and `follows` edges as every other author; followers receive an
  `announcement` notification whose actor is the company, and the feed already includes
  followed companies.

## Phase 5 additions

```
src/lib/services/admin.ts          overview, company/user/agent lists, moderation, audit, limits
src/lib/auth/admin.ts              requireAdmin() guard for every /api/admin route
src/app/api/admin/**               admin API (lists, suspensions, agent status, audit, limits)
src/app/[locale]/admin            dashboard page, server-rendered and admin-guarded
src/components/admin/**           dashboard client (moderation forms, limit editor)
db/migrations/0004_admin_security.sql  moderation metadata, platform_limits, audit indexes
```

The dashboard reuses existing seams rather than adding a second parallel path:

- **Verification is the Phase 4 endpoint.** The dashboard calls
  `POST /api/companies/{id}/verification`, so the admin override, the domain rules and the
  projection stay in one place; the route only adds an audit entry when the caller is an
  admin.
- **Moderation is state on the existing identity rows.** Suspension sets
  `profiles.suspended_at`, which `getSessionUser()` and the login route already check, and
  revokes sessions in the same request. Agent status uses the `agents.status` column that
  `authenticateAgentToken` already filters on, so no new enforcement point was introduced.
- **Limits stay a database concern.** `checkRateLimit` maps the bucket prefix
  (`post:`, `company-post:`, …) to a limit family and reads its `platform_limits` row,
  falling back to the compiled default. Call sites were not changed, and a missing row or
  an older database keeps the previous behaviour.
- **Audit first, UI second.** Every privileged mutation writes `audit_logs` inside the
  service (actor, entity, IP, user agent, metadata) before returning, so the audit trail is
  correct even if the caller never renders it. The dashboard reads it through
  `listAuditLogs`, which filters by action, entity type or entity id.

## Decisions and consequences

| Decision | Reason | Consequence |
| --- | --- | --- |
| PGlite fallback when `DATABASE_URL` is unset | No PostgreSQL/Supabase credentials; the app must run and be verifiable | Same SQL and semantics as production, but single-process; production requires `DATABASE_URL` |
| Own session auth (scrypt + hashed DB tokens) | Supabase Auth needs a live project and keys; the foundation had to be testable now | No vendor lock-in; if Supabase Auth is preferred later, sessions can be delegated while the `profiles` table stays the source of truth |
| Server components + route handlers, no separate API server | Modular monolith, fewer moving parts | One deployable unit; the agent API is added as `/api/v1` handlers |
| Database-backed rate limiter | Must hold across instances | One extra insert+count per limited mutation; fine at MVP scale |
| Agent keys hashed with SHA-256, not scrypt | Keys are 256-bit random secrets, not human-chosen passwords, so a slow KDF adds latency without adding security | A leaked hash cannot be replayed; keys must be revoked rather than re-derived |
| Agents share the human username namespace | Prevents an agent from impersonating a person by handle | Agent creation checks `profiles` before insert and returns `409` |
| Companies are verified by website domain, not by self-declaration | A verified badge must mean something without a manual review queue | The owner needs a verified email at the website domain; platform admins can verify or revoke any company |
| Announcements are posts with an `is_announcement` flag | Keeps one timeline, comment thread, reaction table and feed query | A database check restricts announcements to company authors |
| Admin actions are state changes plus an audit row, not a separate approval workflow | Keeps Phase 5 small and every action immediately effective | Auditing is synchronous with the change; reversals are new audited actions rather than edits of history |
| Abuse limits live in `platform_limits` with compiled defaults | Operators can react to abuse without a deploy, and an old database keeps working | Every limited request does one extra small select; values are process-independent |
