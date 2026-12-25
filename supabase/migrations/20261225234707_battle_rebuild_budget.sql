-- One free account kept the big fights of its last 24 h rebuilt without end (2026-12-24 review, S1): every
-- re-analysis of its session (a small file every few minutes) marked every battle of the session changed, the
-- 10 min ceiling then rebuilt each one, and the save zeroed attempts, so nothing ever ran out. Rewritten after
-- the 2nd pass of the 2026-12-25 review (never applied before it):
--   * battle_link_hashes: the worker compares a session's lines before and after it links them again and marks
--     only the battles whose line changed (or that it joined or left);
--   * battles.rebuilds / rebuilds_since / rebuilt_at: the builds of a battle counted over 24 h
--     (claim_battle_rebuild). A battle already built waits p_gaps[n] since its last counted build (5, 15, then
--     60 min; the worker passes them, apps/worker/src/battles.ts REBUILD_GAPS_MS). Counted at the claim, not the
--     save: a build that crashes or is parked spent the work too. Not counted, never waiting for the gap and
--     never moving rebuilt_at: a rebuild for a new analysis version only (nothing changed in the fight: one per
--     deploy) and the retry of a build that did not save (attempts > 0: bounded by the 3 tries). Before, every
--     claim counted and the gap ran from attempt_at, which every retry moved;
--   * Marcos's decision (2026-12-23, confirmed 2026-12-25): a session that ENTERS the battle for the first time
--     gets the 3 min of quiet with the 10 min ceiling, never the growing gap; the gap is for rebuilds without a
--     new session (the S1 abuse: the same session re-analyzed without end). battle_entries keeps every session
--     that ever entered a battle (battle_sessions rows are deleted and made again on each re-link, so they
--     cannot say "first time"), battles.entered_at the last first entry. link_fight writes both and holds a
--     battle to its first 30 sessions (link_fight_session_cap.sql, applied right after this one), so forged
--     sessions cannot reopen S1;
--   * battles.parked_at: the watchdog's park (apps/worker/src/watchdog.ts) now has its own mark. Before, a
--     join or a leave started the tries over only below 3 to keep the park, but 3 transient failures in a row
--     (a deploy, an OOM, storage) also reach 3: that battle was never built again and its page said "update in
--     a few minutes" for good. Now a join or a leave starts the tries over unless the battle is parked; the
--     claim still stops at 3 tries and never takes a parked battle.
-- Additive only: columns and a table added, functions replaced, nothing dropped but an old signature.

alter table public.battles add column if not exists rebuilds integer not null default 0;
alter table public.battles add column if not exists rebuilds_since timestamptz;
-- the last counted build's claim (the gap counts from it; a version-only rebuild or a retry never moves it)
alter table public.battles add column if not exists rebuilt_at timestamptz;
-- the watchdog parked it (its build held the worker): never claimed again, a join never undoes it
alter table public.battles add column if not exists parked_at timestamptz;
-- the last time a session entered it for the first time (link_fight)
alter table public.battles add column if not exists entered_at timestamptz;

-- every session that ever entered a battle, the first ones first (link_fight's cap reads it)
create table if not exists public.battle_entries (
  battle_id uuid not null references public.battles on delete cascade,
  session_id uuid not null references public.sessions on delete cascade,
  first_at timestamptz not null default now(),
  primary key (battle_id, session_id)
);
alter table public.battle_entries enable row level security;
revoke all on table public.battle_entries from public, anon, authenticated;
grant all on table public.battle_entries to service_role;
-- the sessions in each battle now entered it already
insert into public.battle_entries (battle_id, session_id)
select distinct l.battle_id, l.session_id from public.battle_sessions l
on conflict do nothing;

-- a session's links and the md5 of each stored line (jsonb text: the same line gives the same text)
create or replace function public.battle_link_hashes(p_session uuid)
returns table (battle_id uuid, battle_index integer, fight_md5 text)
language sql stable security definer set search_path = '' as $$
  select l.battle_id, l.battle_index, md5(coalesce(l.fight, 'null'::jsonb)::text)
  from public.battle_sessions l
  where l.session_id = p_session;
$$;
revoke all on function public.battle_link_hashes(uuid) from public, anon, authenticated;
grant execute on function public.battle_link_hashes(uuid) to service_role;

-- the same as 20261223125533_mark_battles_changed_reset; the tries start over for a join or a leave unless the
-- watchdog parked the battle (3 transient failures are not a park)
create or replace function public.mark_battles_changed(p_ids uuid[], p_reset uuid[] default '{}', p_freeze interval default '24 hours')
returns void
language sql security definer set search_path = '' as $$
  update public.battles
     set dirty_since = coalesce(dirty_since, now()),
         changed_at = now(),
         attempts = case when id = any(p_reset) and parked_at is null then 0 else attempts end
   where id = any(p_ids) and created_at > now() - p_freeze;
$$;
revoke all on function public.mark_battles_changed(uuid[], uuid[], interval) from public, anon, authenticated;
grant execute on function public.mark_battles_changed(uuid[], uuid[], interval) to service_role;

-- the same as 20261223123319_battle_rebuild_quiet_window plus the budget (p_gaps; a worker deployed before it
-- gets the defaults)
drop function if exists public.claim_battle_rebuild(text, interval, uuid[], interval, interval);
drop function if exists public.claim_battle_rebuild(text, interval, uuid[], interval, interval, interval[]);
create function public.claim_battle_rebuild(
  p_version text,
  p_lease interval default '15 minutes',
  p_only uuid[] default null,
  p_quiet interval default '3 minutes',
  p_max_wait interval default '10 minutes',
  p_gaps interval[] default array['5 minutes', '15 minutes', '60 minutes']::interval[]
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_counted boolean;
begin
  select b.id,
         -- counted in the budget: not a rebuild for a new analysis version alone, not the retry of a build
         -- that did not save
         not ((b.report_at is not null and b.dirty_since is null and b.report_version is distinct from p_version)
              or b.attempts > 0)
    into v, v_counted
  from public.battles b
  where b.attempts < 3
    and b.parked_at is null
    and (p_only is null or b.id = any(p_only))
    and coalesce(b.claimed_until, '-infinity') < now()
    -- open 24 h after it was created (its sessions come in), and while a change made in those 24 h is
    -- unread; then only a new analysis version rebuilds it, for a week, while every recording of its
    -- sessions is still there and once its sessions carry the new version (a failed session analysis
    -- carries it too: it never blocks its battle); a session deleted after the report rebuilds it at any age
    and (
         b.created_at > now() - interval '24 hours'
      or b.dirty_since is not null
      or (b.report_version is distinct from p_version
          and b.created_at > now() - interval '7 days'
          and not exists (select 1 from public.battle_sessions l join public.recordings r on r.session_id = l.session_id
                          where l.battle_id = b.id and r.purged_at is not null)
          and not exists (select 1 from public.battle_sessions l
                          join public.sessions s on s.id = l.session_id
                          left join public.reports r on r.session_id = s.id
                          where l.battle_id = b.id and s.deleted_at is null and r.analysis_version is distinct from p_version))
      or exists (select 1 from public.battle_sessions l
                 join public.sessions s on s.id = l.session_id
                 where l.battle_id = b.id and s.deleted_at > b.report_at)
    )
    and exists (select 1 from public.battle_sessions l where l.battle_id = b.id)
    -- something to build
    and (
         b.report_at is null
      or b.dirty_since is not null
      or b.report_version is distinct from p_version
      -- a linked session analyzed since the battle read it (or never read: a link made after the read)
      or exists (
            select 1 from public.battle_sessions l
            join public.sessions s on s.id = l.session_id
            left join public.reports r on r.session_id = s.id
            where l.battle_id = b.id and (r.analyzed_at is distinct from l.seen_at or s.deleted_at > b.report_at))
    )
    -- not built too often (apps/worker/src/battles.ts rebuildWaitMs says the same): its least time since the
    -- last counted build passed (p_gaps[n] after n counted builds in its 24 h, the last one after that). Never
    -- waiting for it: the first version (and its retries), nothing counted in its last 24 h, a session that
    -- entered it for the first time since the last counted build (the quiet window below still holds), a
    -- rebuild for a new analysis version alone, the retry of a build that did not save (the 3 tries bound it),
    -- a session deleted after the report
    and (
         (b.report_at is null and not b.report_stored)
      or coalesce(b.rebuilds_since, '-infinity') <= now() - interval '24 hours'
      or b.rebuilds < 1
      or coalesce(b.entered_at, '-infinity') > coalesce(b.rebuilt_at, b.report_at, '-infinity')
      or (b.report_at is not null and b.dirty_since is null and b.report_version is distinct from p_version)
      or b.attempts > 0
      or coalesce(b.rebuilt_at, b.report_at, '-infinity')
           <= now() - coalesce(p_gaps[least(b.rebuilds, coalesce(cardinality(p_gaps), 0))], interval '0')
      or exists (select 1 from public.battle_sessions l
                 join public.sessions s on s.id = l.session_id
                 where l.battle_id = b.id and s.deleted_at > b.report_at)
    )
    -- and now is the time to build it
    and (
         -- the first version at once: nobody waits for a report that does not exist yet
         (b.report_at is null and not b.report_stored)
         -- one session: its own report is copied, cheap
      or (select count(*) from public.battle_sessions l where l.battle_id = b.id) <= 1
         -- a session deleted after the report leaves it at once
      or exists (select 1 from public.battle_sessions l
                 join public.sessions s on s.id = l.session_id
                 where l.battle_id = b.id and s.deleted_at > b.report_at)
         -- the ceiling, from the first change the battle has not read (a battle older than the columns: its
         -- last save)
      or coalesce(b.dirty_since, b.report_at, '-infinity') < now() - p_max_wait
         -- quiet: no change for p_quiet, and none of its sessions uploading or with an analysis pending
      or (coalesce(b.changed_at, '-infinity') < now() - p_quiet
          and not exists (
                select 1 from public.battle_sessions l
                join public.sessions s on s.id = l.session_id
                left join public.reports r on r.session_id = s.id
                where l.battle_id = b.id and s.deleted_at is null
                  and (s.last_upload_at > now() - p_quiet
                       or r.generated_at is null
                       or s.last_upload_at > r.generated_at
                       or r.claimed_until > now())))
    )
  order by (b.report_at is null and not b.report_stored) desc,
           (b.report_at is null or b.report_version is not distinct from p_version) desc,
           b.end_at desc
  limit 1
  for update of b skip locked;
  if v is not null then
    update public.battles
       set attempts = attempts + 1, attempt_at = now(), claimed_until = now() + p_lease,
           -- the counted builds of its last 24 h (the window starts at the first one): the save never zeroes them
           rebuilds = case when not v_counted then rebuilds
                           when rebuilds_since > now() - interval '24 hours' then rebuilds + 1 else 1 end,
           rebuilds_since = case when not v_counted then rebuilds_since
                                 when rebuilds_since > now() - interval '24 hours' then rebuilds_since else now() end,
           rebuilt_at = case when v_counted then now() else rebuilt_at end
     where id = v;
  end if;
  return v;
end $$;
revoke all on function public.claim_battle_rebuild(text, interval, uuid[], interval, interval, interval[]) from public, anon, authenticated;
grant execute on function public.claim_battle_rebuild(text, interval, uuid[], interval, interval, interval[]) to service_role;

notify pgrst, 'reload schema';
