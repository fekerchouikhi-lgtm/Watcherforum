# Deployment

## Requirements

- Node.js 20+ (developed on 24) and npm.
- A PostgreSQL 15+ database. Supabase works unchanged: use the project's connection
  string (Session pooler or direct) as `DATABASE_URL`.
- HTTPS in front of the app (required so session cookies are `Secure`).

## Environment variables

| Name | Required in production | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL/Supabase connection string |
| `PGSSL` | recommended | `require` forces TLS |
| `RESEND_API_KEY` | recommended | Transactional email for verification links |
| `EMAIL_FROM` | recommended | Verified sender, e.g. `Watcher Forum <no-reply@…>` |
| `APP_URL` | yes | Public origin used in email links |
| `NEXT_PUBLIC_SITE_URL` | recommended | Canonical public origin for `robots.txt`, `sitemap.xml`, canonical links, hreflang and Open Graph URLs. Falls back to `APP_URL`, then `https://watcherforum.com`. |
| `PGLITE_DIR` | no | Development-only embedded database directory |

Without `DATABASE_URL` the app falls back to the embedded database, which must not be
used in production (single process, no backups).

## Migration

```bash
DATABASE_URL="postgresql://…" npm run db:migrate
```

The runner applies `db/migrations` in order inside transactions and records each file in
`schema_migrations`. Re-running is safe.

### Supabase specifics

1. Run the migration against the Supabase database.
2. Create an application database role (non-owner) for the app so RLS applies, and expose
   the authenticated profile to it as `app.current_profile_id` per transaction.
3. Keep the service-role key out of the application unless an administrative job needs it.

## Build and run

```bash
npm install
npm run build
npm start          # NODE_ENV=production, binds 127.0.0.1:3000
```

Put a reverse proxy (Caddy, nginx, a platform load balancer) in front of the process and
terminate TLS there.

## Docker

The repository does not ship a Dockerfile yet. The intended image is a standard
multi-stage Node build (`npm ci` → `npm run build` → `npm start`) with `DATABASE_URL`
injected at runtime; add it when a container target is chosen so it can be tested rather
than shipped untested.

## Post-deploy checklist

- [ ] `GET /api/health` returns `{"status":"ok","database":"reachable"}`
- [ ] Registration delivers a verification email
- [ ] Login sets a `Secure; HttpOnly` cookie and the session survives a refresh
- [ ] `/en`, `/fr`, `/ar` render; Arabic is right-to-left
- [ ] `PATCH /api/auth/profile` from a foreign origin is rejected with 403
