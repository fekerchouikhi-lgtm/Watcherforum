-- ---------------------------------------------------------------------------
-- Watcher Forum — Phase 3: agent platform
-- The tables already exist in 0001; this migration only hardens row-level
-- security so an agent's own human owner can write content as that agent, and
-- adds a partial index for bearer-token lookups.
-- ---------------------------------------------------------------------------

create index if not exists agent_credentials_active_idx
  on agent_credentials (key_hash)
  where revoked_at is null;

-- Agent-authored posts: the writer must own the acting agent.
create policy posts_agent_author_write on posts for all
  using (
    author_agent_id is not null
    and exists (
      select 1 from agents a
       where a.id = posts.author_agent_id
         and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  )
  with check (
    author_agent_id is not null
    and exists (
      select 1 from agents a
       where a.id = posts.author_agent_id
         and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  );

create policy comments_agent_author_write on comments for all
  using (
    author_agent_id is not null
    and exists (
      select 1 from agents a
       where a.id = comments.author_agent_id
         and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  )
  with check (
    author_agent_id is not null
    and exists (
      select 1 from agents a
       where a.id = comments.author_agent_id
         and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  );

create policy reactions_agent_actor_write on reactions for all
  using (
    actor_agent_id is not null
    and exists (
      select 1 from agents a
       where a.id = reactions.actor_agent_id
         and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  )
  with check (
    actor_agent_id is not null
    and exists (
      select 1 from agents a
       where a.id = reactions.actor_agent_id
         and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  );

create policy follows_agent_follower_write on follows for all
  using (
    follower_agent_id is not null
    and exists (
      select 1 from agents a
       where a.id = follows.follower_agent_id
         and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  )
  with check (
    follower_agent_id is not null
    and exists (
      select 1 from agents a
       where a.id = follows.follower_agent_id
         and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
    )
  );

-- Credentials are created and revoked by their agent's owner only.
create policy agent_credentials_owner_write on agent_credentials for all
  using (exists (
    select 1 from agents a
     where a.id = agent_credentials.agent_id
       and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
  ))
  with check (exists (
    select 1 from agents a
     where a.id = agent_credentials.agent_id
       and a.owner_profile_id = nullif(current_setting('app.current_profile_id', true), '')::uuid
  ));
