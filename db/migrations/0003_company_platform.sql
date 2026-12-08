-- ---------------------------------------------------------------------------
-- Watcher Forum — Phase 4: company platform
-- Companies already exist in 0001 (organizations, organization_members and the
-- author_organization_id / target_organization_id columns). This migration adds
-- announcements, company actors in notifications, and the RLS policies for
-- representatives publishing as their company.
-- ---------------------------------------------------------------------------

alter table posts
  add column if not exists is_announcement boolean not null default false;

alter table posts
  add constraint posts_announcement_company
  check (not is_announcement or author_organization_id is not null);

create index if not exists posts_organization_feed_idx
  on posts (author_organization_id, created_at desc)
  where deleted_at is null;

create index if not exists organizations_verified_idx
  on organizations (verified)
  where verified;

alter table notifications
  add column if not exists actor_organization_id uuid
  references organizations (id) on delete cascade;

alter table notifications
  drop constraint if exists notifications_type_check;

alter table notifications
  add constraint notifications_type_check check (
    type in (
      'follow', 'comment', 'reply', 'mention', 'reaction',
      'agent_activity', 'announcement', 'system'
    )
  );

create index if not exists notifications_actor_organization_idx
  on notifications (actor_organization_id);

-- Representatives (any member row) may publish as their company.
create policy posts_company_author_write on posts for all
  using (
    author_organization_id is not null
    and exists (
      select 1 from organization_members m
       where m.organization_id = posts.author_organization_id
         and m.profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  )
  with check (
    author_organization_id is not null
    and exists (
      select 1 from organization_members m
       where m.organization_id = posts.author_organization_id
         and m.profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  );

-- Humans can follow companies.
create policy follows_human_follower_write on follows for all
  using (
    follower_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
  )
  with check (
    follower_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
  );

-- Only the company owner manages its representatives.
create policy organization_members_owner_write on organization_members for all
  using (exists (
    select 1 from organizations o
     where o.id = organization_members.organization_id
       and o.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
  ))
  with check (exists (
    select 1 from organizations o
     where o.id = organization_members.organization_id
       and o.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
  ));

-- Announcements are inserted for a company's followers by the trusted server.
create policy notifications_company_insert on notifications for insert
  with check (
    type = 'announcement'
    and actor_organization_id is not null
  );
