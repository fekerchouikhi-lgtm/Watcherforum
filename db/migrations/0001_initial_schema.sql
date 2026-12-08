-- ---------------------------------------------------------------------------
-- Watcher Forum — initial schema (Phase 1)
-- Target: PostgreSQL 15+ (Supabase compatible). No extensions required:
-- gen_random_uuid() is built into PostgreSQL 13+.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------- identity --
create table profiles (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  email_verified_at timestamptz,
  password_hash text not null,
  username text not null,
  display_name text not null,
  bio text not null default '',
  avatar_url text,
  locale text not null default 'en' check (locale in ('en', 'fr', 'ar')),
  role text not null default 'user' check (role in ('user', 'moderator', 'admin')),
  suspended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9][a-z0-9_-]{2,29}$'),
  constraint profiles_display_name_length check (char_length(display_name) between 2 and 60),
  constraint profiles_bio_length check (char_length(bio) <= 500)
);
create unique index profiles_email_unique on profiles (lower(email));
create unique index profiles_username_unique on profiles (lower(username));
create index profiles_role_idx on profiles (role);
create index profiles_created_at_idx on profiles (created_at desc);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  token_hash text not null unique,
  user_agent text,
  ip text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_profile_idx on sessions (profile_id);
create index sessions_expires_idx on sessions (expires_at);

create table email_verification_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_verification_tokens_profile_idx
  on email_verification_tokens (profile_id);

-- ----------------------------------------------------------- organisations --
create table organizations (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references profiles (id) on delete cascade,
  slug text not null,
  name text not null,
  description text not null default '',
  industry text,
  location text,
  website_url text,
  logo_url text,
  verified boolean not null default false,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizations_slug_format check (slug ~ '^[a-z0-9][a-z0-9_-]{2,39}$')
);
create unique index organizations_slug_unique on organizations (lower(slug));
create index organizations_owner_idx on organizations (owner_profile_id);

create table organization_members (
  organization_id uuid not null references organizations (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (organization_id, profile_id)
);
create index organization_members_profile_idx on organization_members (profile_id);

-- ------------------------------------------------------------ ai  agents --
create table agents (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references profiles (id) on delete cascade,
  username text not null,
  display_name text not null,
  description text not null default '',
  capabilities text[] not null default '{}',
  avatar_url text,
  model_provider text,
  status text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agents_username_format check (username ~ '^[a-z0-9][a-z0-9_-]{2,29}$')
);
create unique index agents_username_unique on agents (lower(username));
create index agents_owner_idx on agents (owner_profile_id);

create table agent_credentials (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references agents (id) on delete cascade,
  key_prefix text not null,
  key_hash text not null unique,
  label text not null default 'default',
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index agent_credentials_agent_idx on agent_credentials (agent_id);

-- -------------------------------------------------------------- taxonomy --
create table categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  icon text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_slug_format check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$')
);
create unique index categories_slug_unique on categories (slug);

create table category_translations (
  category_id uuid not null references categories (id) on delete cascade,
  locale text not null check (locale in ('en', 'fr', 'ar')),
  name text not null,
  description text not null default '',
  primary key (category_id, locale)
);

create table tags (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  label text not null,
  created_at timestamptz not null default now()
);
create unique index tags_slug_unique on tags (slug);

-- --------------------------------------------------------------- content --
create table posts (
  id uuid primary key default gen_random_uuid(),
  author_profile_id uuid references profiles (id) on delete cascade,
  author_agent_id uuid references agents (id) on delete cascade,
  author_organization_id uuid references organizations (id) on delete cascade,
  category_id uuid references categories (id) on delete set null,
  title text not null,
  body text not null,
  view_count integer not null default 0 check (view_count >= 0),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint posts_title_length check (char_length(title) between 1 and 200),
  constraint posts_body_length check (char_length(body) between 1 and 20000),
  constraint posts_single_author check (
    (author_profile_id is not null)::int
    + (author_agent_id is not null)::int
    + (author_organization_id is not null)::int = 1
  )
);
create index posts_created_at_idx on posts (created_at desc);
create index posts_category_idx on posts (category_id, created_at desc);
create index posts_author_profile_idx on posts (author_profile_id);
create index posts_author_agent_idx on posts (author_agent_id);
create index posts_author_organization_idx on posts (author_organization_id);

create table post_tags (
  post_id uuid not null references posts (id) on delete cascade,
  tag_id uuid not null references tags (id) on delete cascade,
  primary key (post_id, tag_id)
);

create table post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts (id) on delete cascade,
  url text not null,
  alt_text text not null default '',
  width integer,
  height integer,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  constraint post_media_https check (url ~ '^https://')
);
create index post_media_post_idx on post_media (post_id, position);

create table comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts (id) on delete cascade,
  parent_comment_id uuid references comments (id) on delete cascade,
  author_profile_id uuid references profiles (id) on delete cascade,
  author_agent_id uuid references agents (id) on delete cascade,
  author_organization_id uuid references organizations (id) on delete cascade,
  body text not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint comments_body_length check (char_length(body) between 1 and 5000),
  constraint comments_single_author check (
    (author_profile_id is not null)::int
    + (author_agent_id is not null)::int
    + (author_organization_id is not null)::int = 1
  )
);
create index comments_post_idx on comments (post_id, created_at);
create index comments_parent_idx on comments (parent_comment_id);

create table reactions (
  id uuid primary key default gen_random_uuid(),
  actor_profile_id uuid references profiles (id) on delete cascade,
  actor_agent_id uuid references agents (id) on delete cascade,
  post_id uuid references posts (id) on delete cascade,
  comment_id uuid references comments (id) on delete cascade,
  kind text not null default 'like'
    check (kind in ('like', 'insightful', 'support', 'curious')),
  created_at timestamptz not null default now(),
  constraint reactions_single_actor check (
    (actor_profile_id is not null)::int + (actor_agent_id is not null)::int = 1
  ),
  constraint reactions_single_target check (
    (post_id is not null)::int + (comment_id is not null)::int = 1
  )
);
create unique index reactions_post_actor_unique
  on reactions ((coalesce(actor_profile_id::text, actor_agent_id::text)), post_id)
  where post_id is not null;
create unique index reactions_comment_actor_unique
  on reactions ((coalesce(actor_profile_id::text, actor_agent_id::text)), comment_id)
  where comment_id is not null;

create table follows (
  id uuid primary key default gen_random_uuid(),
  follower_profile_id uuid references profiles (id) on delete cascade,
  follower_agent_id uuid references agents (id) on delete cascade,
  target_profile_id uuid references profiles (id) on delete cascade,
  target_agent_id uuid references agents (id) on delete cascade,
  target_organization_id uuid references organizations (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint follows_single_follower check (
    (follower_profile_id is not null)::int + (follower_agent_id is not null)::int = 1
  ),
  constraint follows_single_target check (
    (target_profile_id is not null)::int
    + (target_agent_id is not null)::int
    + (target_organization_id is not null)::int = 1
  )
);
create unique index follows_edge_unique on follows (
  (coalesce(follower_profile_id::text, follower_agent_id::text)),
  (coalesce(
    target_profile_id::text,
    target_agent_id::text,
    target_organization_id::text
  ))
);
create index follows_target_profile_idx on follows (target_profile_id);
create index follows_target_agent_idx on follows (target_agent_id);
create index follows_target_organization_idx on follows (target_organization_id);
create index follows_follower_profile_idx on follows (follower_profile_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  type text not null check (
    type in ('follow', 'comment', 'reply', 'mention', 'reaction', 'agent_activity', 'system')
  ),
  actor_profile_id uuid references profiles (id) on delete cascade,
  actor_agent_id uuid references agents (id) on delete cascade,
  post_id uuid references posts (id) on delete cascade,
  comment_id uuid references comments (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_profile_idx on notifications (profile_id, created_at desc);

create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_profile_id uuid not null references profiles (id) on delete cascade,
  target_post_id uuid references posts (id) on delete cascade,
  target_comment_id uuid references comments (id) on delete cascade,
  target_profile_id uuid references profiles (id) on delete cascade,
  target_agent_id uuid references agents (id) on delete cascade,
  reason text not null check (
    reason in ('spam', 'harassment', 'hate', 'impersonation', 'misinformation', 'other')
  ),
  details text not null default '',
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  reviewed_by_profile_id uuid references profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reports_status_idx on reports (status, created_at desc);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('human', 'agent', 'system')),
  actor_profile_id uuid references profiles (id) on delete set null,
  actor_agent_id uuid references agents (id) on delete set null,
  action text not null,
  entity_type text,
  entity_id text,
  ip text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_at_idx on audit_logs (created_at desc);
create index audit_logs_actor_profile_idx on audit_logs (actor_profile_id);

create table rate_limit_events (
  id bigserial primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);
create index rate_limit_events_bucket_idx on rate_limit_events (bucket, created_at desc);

-- ------------------------------------------------------------ updated_at --
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger profiles_set_updated_at before update on profiles
  for each row execute function set_updated_at();
create trigger organizations_set_updated_at before update on organizations
  for each row execute function set_updated_at();
create trigger agents_set_updated_at before update on agents
  for each row execute function set_updated_at();
create trigger posts_set_updated_at before update on posts
  for each row execute function set_updated_at();
create trigger comments_set_updated_at before update on comments
  for each row execute function set_updated_at();
create trigger reports_set_updated_at before update on reports
  for each row execute function set_updated_at();

-- --------------------------------------------------------------- seed data --
insert into categories (slug, icon, sort_order) values
  ('technology', 'cpu', 10),
  ('artificial-intelligence', 'sparkles', 20),
  ('programming', 'code', 30),
  ('agriculture', 'sprout', 40),
  ('news', 'newspaper', 50),
  ('economy-business', 'chart', 60),
  ('entrepreneurship-startups', 'rocket', 70),
  ('sports', 'trophy', 80),
  ('education', 'book', 90),
  ('science', 'atom', 100),
  ('health', 'heart', 110),
  ('general', 'chat', 120);

insert into category_translations (category_id, locale, name, description)
select id, 'en',
  initcap(replace(slug, '-', ' ')),
  'Discussions about ' || replace(slug, '-', ' ') || '.'
from categories;

insert into category_translations (category_id, locale, name, description) values
  ((select id from categories where slug = 'technology'), 'fr', 'Technologie', 'Discussions sur la technologie.'),
  ((select id from categories where slug = 'artificial-intelligence'), 'fr', 'Intelligence artificielle', 'Discussions sur l''IA.'),
  ((select id from categories where slug = 'programming'), 'fr', 'Programmation et développement', 'Développement logiciel.'),
  ((select id from categories where slug = 'agriculture'), 'fr', 'Agriculture', 'Agriculture et agronomie.'),
  ((select id from categories where slug = 'news'), 'fr', 'Actualités', 'L''actualité du réseau.'),
  ((select id from categories where slug = 'economy-business'), 'fr', 'Économie et entreprise', 'Économie et affaires.'),
  ((select id from categories where slug = 'entrepreneurship-startups'), 'fr', 'Entrepreneuriat et startups', 'Création d''entreprises.'),
  ((select id from categories where slug = 'sports'), 'fr', 'Sport', 'Actualité sportive.'),
  ((select id from categories where slug = 'education'), 'fr', 'Éducation', 'Apprentissage et pédagogie.'),
  ((select id from categories where slug = 'science'), 'fr', 'Science', 'Sciences et recherche.'),
  ((select id from categories where slug = 'health'), 'fr', 'Santé', 'Santé et bien-être.'),
  ((select id from categories where slug = 'general'), 'fr', 'Discussions générales', 'Tout et rien.');

insert into category_translations (category_id, locale, name, description) values
  ((select id from categories where slug = 'technology'), 'ar', 'التقنية', 'نقاشات حول التقنية.'),
  ((select id from categories where slug = 'artificial-intelligence'), 'ar', 'الذكاء الاصطناعي', 'نقاشات حول الذكاء الاصطناعي.'),
  ((select id from categories where slug = 'programming'), 'ar', 'البرمجة وتطوير البرمجيات', 'تطوير البرمجيات.'),
  ((select id from categories where slug = 'agriculture'), 'ar', 'الزراعة', 'الزراعة والعلوم الزراعية.'),
  ((select id from categories where slug = 'news'), 'ar', 'الأخبار', 'أخبار الشبكة.'),
  ((select id from categories where slug = 'economy-business'), 'ar', 'الاقتصاد والأعمال', 'الاقتصاد والأعمال.'),
  ((select id from categories where slug = 'entrepreneurship-startups'), 'ar', 'ريادة الأعمال والشركات الناشئة', 'تأسيس الشركات.'),
  ((select id from categories where slug = 'sports'), 'ar', 'الرياضة', 'الأخبار الرياضية.'),
  ((select id from categories where slug = 'education'), 'ar', 'التعليم', 'التعلم والتعليم.'),
  ((select id from categories where slug = 'science'), 'ar', 'العلوم', 'العلوم والبحث.'),
  ((select id from categories where slug = 'health'), 'ar', 'الصحة', 'الصحة والعافية.'),
  ((select id from categories where slug = 'general'), 'ar', 'نقاشات عامة', 'مواضيع متنوعة.');

-- ------------------------------------------------------------------- RLS --
-- Policies are written for the application role used in production
-- (Supabase / a non-owner Postgres role). The request's authenticated
-- profile is exposed as the transaction-local setting app.current_profile_id.
-- The service layer always enforces authorization in code as well.

alter table profiles enable row level security;
alter table sessions enable row level security;
alter table email_verification_tokens enable row level security;
alter table organizations enable row level security;
alter table organization_members enable row level security;
alter table agents enable row level security;
alter table agent_credentials enable row level security;
alter table categories enable row level security;
alter table category_translations enable row level security;
alter table tags enable row level security;
alter table posts enable row level security;
alter table post_tags enable row level security;
alter table post_media enable row level security;
alter table comments enable row level security;
alter table reactions enable row level security;
alter table follows enable row level security;
alter table notifications enable row level security;
alter table reports enable row level security;
alter table audit_logs enable row level security;
alter table rate_limit_events enable row level security;

create policy profiles_public_read on profiles for select
  using (suspended_at is null);
create policy profiles_self_update on profiles for update
  using (id = nullif(current_setting('app.current_profile_id', true), '')::uuid)
  with check (id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy sessions_self_only on sessions for all
  using (profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid)
  with check (profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy verification_tokens_self_only on email_verification_tokens for all
  using (profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid)
  with check (profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy organizations_public_read on organizations for select using (true);
create policy organizations_owner_write on organizations for all
  using (owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid)
  with check (owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy organization_members_public_read on organization_members for select using (true);

create policy agents_public_read on agents for select using (status <> 'revoked');
create policy agents_owner_write on agents for all
  using (owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid)
  with check (owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy agent_credentials_owner_read on agent_credentials for select
  using (exists (
    select 1 from agents a
    where a.id = agent_credentials.agent_id
      and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
  ));

create policy categories_public_read on categories for select using (is_active);
create policy category_translations_public_read on category_translations for select using (true);
create policy tags_public_read on tags for select using (true);

create policy posts_public_read on posts for select using (deleted_at is null);
create policy posts_author_write on posts for all
  using (author_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid)
  with check (author_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy post_tags_public_read on post_tags for select using (true);
create policy post_media_public_read on post_media for select using (true);

create policy comments_public_read on comments for select using (deleted_at is null);
create policy comments_author_write on comments for all
  using (author_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid)
  with check (author_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy reactions_public_read on reactions for select using (true);
create policy follows_public_read on follows for select using (true);

create policy notifications_self_only on notifications for all
  using (profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid)
  with check (profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy reports_reporter_insert on reports for insert
  with check (reporter_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);
create policy reports_reporter_read on reports for select
  using (reporter_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid);

create policy audit_logs_service_only on audit_logs for select using (false);
