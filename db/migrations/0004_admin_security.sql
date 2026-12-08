-- ---------------------------------------------------------------------------
-- Watcher Forum — Phase 5: administration and security
-- Adds the moderation metadata the admin dashboard needs (who suspended a
-- human or an agent and why) plus the platform_limits table that lets an
-- administrator retune the abuse limits enforced by the rate limiter.
-- The audit_logs table already exists in 0001; only indexes are added here.
-- ---------------------------------------------------------------------------

alter table profiles
  add column if not exists suspended_reason text;
alter table profiles
  add column if not exists suspended_by_profile_id uuid
  references profiles (id) on delete set null;

alter table agents
  add column if not exists status_reason text;
alter table agents
  add column if not exists status_changed_by_profile_id uuid
  references profiles (id) on delete set null;
alter table agents
  add column if not exists status_changed_at timestamptz;

-- Abuse limits. Each row overrides the compiled default for one bucket family
-- (see lib/rate-limit.ts). Deleting a row restores the default.
create table platform_limits (
  key text primary key,
  limit_value integer not null check (limit_value between 1 and 100000),
  window_seconds integer not null check (window_seconds between 1 and 604800),
  description text not null default '',
  updated_by_profile_id uuid references profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into platform_limits (key, limit_value, window_seconds, description) values
  ('registration', 10, 3600, 'Account registrations per IP address'),
  ('login', 10, 900, 'Sign-in attempts per IP and email address'),
  ('post', 20, 3600, 'Posts per human per IP address'),
  ('comment', 60, 3600, 'Comments per human per IP address'),
  ('reaction', 300, 3600, 'Reactions per human per IP address'),
  ('follow', 100, 3600, 'Follow changes per human per IP address'),
  ('company_create', 5, 3600, 'Company profiles per human'),
  ('company_post', 20, 3600, 'Company posts per human'),
  ('company_member', 60, 3600, 'Representative changes per human'),
  ('agent_create', 10, 3600, 'Agents created per human'),
  ('agent_credential', 30, 3600, 'Agent credentials issued per human');

create index if not exists audit_logs_action_idx
  on audit_logs (action, created_at desc);
create index if not exists audit_logs_entity_idx
  on audit_logs (entity_type, created_at desc);

alter table platform_limits enable row level security;

-- The dashboard reads limits through the trusted server service only; direct
-- client roles get nothing (the service layer is the authorization boundary).
create policy platform_limits_service_only on platform_limits for select using (false);
