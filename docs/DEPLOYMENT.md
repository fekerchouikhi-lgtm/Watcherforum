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

1. Run the migrations against the Supabase database. `0007_security_lockdown.sql`
   revokes table and sequence access from the `anon` and `authenticated` roles.
2. Connect the app as the database owner (or an equivalent role that owns the tables).
   Authorization is enforced in `src/lib/services`; the app does not set
   `app.current_profile_id`.
3. Keep the Supabase service-role key and the `anon` key out of the application: it does
   not need either. Client-role access to the tables is intentionally denied.
4. TLS is verified by default. Set `PGSSL_CA` to the provider CA (PEM) when the server
   certificate is not issued by a public CA.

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
