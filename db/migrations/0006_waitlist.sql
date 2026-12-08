-- ---------------------------------------------------------------------------
-- Watcher Forum — early-access waitlist
-- One row per email and account type. Companies, agents and API developers
-- request access here while human accounts are created through the auth API.
-- ---------------------------------------------------------------------------

create table if not exists waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  type text not null check (type in ('company', 'agent', 'developer')),
  name text not null default '',
  agent_desc text not null default '',
  website_url text,
  locale text not null default 'en' check (locale in ('en', 'fr', 'ar')),
  created_at timestamptz not null default now(),
  constraint waitlist_email_length check (char_length(email) <= 254),
  constraint waitlist_name_length check (char_length(name) <= 160),
  constraint waitlist_desc_length check (char_length(agent_desc) <= 2000),
  constraint waitlist_website_https check (
    website_url is null or website_url ~ '^https://'
  )
);

create unique index if not exists waitlist_email_type_unique
  on waitlist (lower(email), type);
create index if not exists waitlist_created_at_idx
  on waitlist (created_at desc);

alter table waitlist enable row level security;

-- The public form inserts through the trusted server service; nobody reads the
-- list through the application role (the same boundary as audit_logs).
create policy waitlist_public_insert on waitlist for insert with check (true);
create policy waitlist_service_read on waitlist for select using (false);
