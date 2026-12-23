-- A battle was claimed again as soon as any linked session finished an analysis, and every session that
-- joined or left nulled its report_at: a 326-player fight recorded by 9 accounts over 8 minutes was rebuilt
-- 6 times (44 s and 2.4 GB each), each null put it back at the front as a first build, and the site's caches
-- (keyed on report_at) were dropped on every join (2026-12-23). Now a join, a leave or a re-analysis marks
-- the battle changed with the database's clock (mark_battles_changed); report_at is only ever the last
-- save's stamp. The first version is still built at once; later ones wait until the battle's sessions are
-- quiet (no change, upload or analysis pending for p_quiet), never longer than p_max_wait from the first
-- change the battle has not read. The worker passes both (apps/worker/src/battles.ts); the defaults only
-- serve a worker deployed before it.

alter table public.battles add column if not exists dirty_since timestamptz;
alter table public.battles add column if not exists changed_at timestamptz;

-- dirty_since: the first change the last build has not read (the ceiling counts from it); changed_at: the
-- latest one (the quiet window, and the save clears dirty_since only if no change came while it built)
create or replace function public.mark_battles_changed(p_ids uuid[], p_freeze interval default '24 hours')
returns void
language sql security definer set search_path = '' as $$
  update public.battles
     set dirty_since = coalesce(dirty_since, now()), changed_at = now(), attempts = 0
   where id = any(p_ids) and created_at > now() - p_freeze;
$$;
revoke all on function public.mark_battles_changed(uuid[], interval) from public, anon, authenticated;
grant execute on function public.mark_battles_changed(uuid[], interval) to service_role;

drop function if exists public.claim_battle_rebuild(text, interval, uuid[]);
create function public.claim_battle_rebuild(
  p_version text,
  p_lease interval default '15 minutes',
  p_only uuid[] default null,
  p_quiet interval default '3 minutes',
  p_max_wait interval default '10 minutes'
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select b.id into v
  from public.battles b
  where b.attempts < 3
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
    update public.battles set attempts = attempts + 1, attempt_at = now(), claimed_until = now() + p_lease where id = v;
  end if;
  return v;
end $$;
revoke all on function public.claim_battle_rebuild(text, interval, uuid[], interval, interval) from public, anon, authenticated;
grant execute on function public.claim_battle_rebuild(text, interval, uuid[], interval, interval) to service_role;
