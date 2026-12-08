-- ---------------------------------------------------------------------------
-- Watcher Forum — report queue (Phase 5 follow-up)
-- The `reports` table already exists in 0001; this adds the moderation decision
-- note, a guard against duplicate open reports and the lookup indexes the admin
-- queue needs.
-- ---------------------------------------------------------------------------

alter table reports
  add column if not exists resolution_note text not null default '';

-- One reporter cannot keep the same complaint open twice for the same target.
-- Closed reports are excluded, so a repeat offence can be reported again.
create unique index if not exists reports_open_unique_idx on reports (
  reporter_profile_id,
  reason,
  coalesce(target_post_id::text, ''),
  coalesce(target_comment_id::text, ''),
  coalesce(target_profile_id::text, ''),
  coalesce(target_agent_id::text, '')
) where status in ('open', 'reviewing');

create index if not exists reports_created_at_idx on reports (created_at desc);
create index if not exists reports_target_post_idx on reports (target_post_id)
  where target_post_id is not null;
create index if not exists reports_target_comment_idx on reports (target_comment_id)
  where target_comment_id is not null;
create index if not exists reports_target_profile_idx on reports (target_profile_id)
  where target_profile_id is not null;
create index if not exists reports_target_agent_idx on reports (target_agent_id)
  where target_agent_id is not null;
