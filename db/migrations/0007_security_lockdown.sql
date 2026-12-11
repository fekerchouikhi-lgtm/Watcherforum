-- ---------------------------------------------------------------------------
-- Watcher Forum — urgent security lockdown (0007)
--
-- 1. Direct database roles (Supabase `anon` / `authenticated`) lose every
--    grant on the public schema and on future tables/sequences. The app
--    connects as the table owner and the service layer is the authorization
--    boundary, so no policy should ever expose rows to a client role.
-- 2. Company verification becomes request-only for owners; an administrator
--    grants the badge. Renaming a company clears it (see services/companies).
-- 3. Moderation hides posts and comments instead of deleting them.
-- 4. Companies become reportable.
-- 5. A per-account login limit that does not depend on the client IP.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------- direct role lockdown --
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('alter default privileges in schema public revoke all on tables from %I', r);
      execute format('alter default privileges in schema public revoke all on sequences from %I', r);
    end if;
  end loop;
end $$;

-- schema_migrations is created by scripts/migrate.mjs before this file runs,
-- so it exists here. No client role may read or write it.
alter table schema_migrations enable row level security;

-- These policies were the documented direct-read/insert paths. They are
-- removed; the server services read the tables as the owner.
drop policy if exists profiles_public_read on profiles;
drop policy if exists notifications_company_insert on notifications;

-- ------------------------------------------------- company verification ----
alter table organizations
  add column if not exists verification_requested_at timestamptz;

-- --------------------------------------------------------- moderation ------
alter table posts
  add column if not exists hidden_at timestamptz;
alter table posts
  add column if not exists hidden_by_profile_id uuid
  references profiles (id) on delete set null;
alter table posts
  add column if not exists hidden_reason text;

alter table comments
  add column if not exists hidden_at timestamptz;
alter table comments
  add column if not exists hidden_by_profile_id uuid
  references profiles (id) on delete set null;
alter table comments
  add column if not exists hidden_reason text;

create index if not exists posts_hidden_idx on posts (hidden_at)
  where hidden_at is not null;
create index if not exists comments_hidden_idx on comments (hidden_at)
  where hidden_at is not null;

-- --------------------------------------------------- company reports -------
alter table reports
  add column if not exists target_organization_id uuid
  references organizations (id) on delete cascade;

create index if not exists reports_target_organization_idx
  on reports (target_organization_id)
  where target_organization_id is not null;

-- Rebuild the duplicate-open-report guard so it also covers companies.
drop index if exists reports_open_unique_idx;
create unique index if not exists reports_open_unique_idx on reports (
  reporter_profile_id,
  reason,
  coalesce(target_post_id::text, ''),
  coalesce(target_comment_id::text, ''),
  coalesce(target_profile_id::text, ''),
  coalesce(target_agent_id::text, ''),
  coalesce(target_organization_id::text, '')
) where status in ('open', 'reviewing');

-- ------------------------------------------- per-account login limit -------
insert into platform_limits (key, limit_value, window_seconds, description) values
  ('login_account', 20, 900, 'Sign-in attempts per email address, regardless of IP')
on conflict (key) do nothing;
