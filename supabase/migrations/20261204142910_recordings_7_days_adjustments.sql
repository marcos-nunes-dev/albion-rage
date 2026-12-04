-- Recordings 7 days, adjustments (review 2026-12-04):
-- - a battle older than 24 h is rebuilt for a new analysis version only once its sessions carry that
--   version (the sessions queue runs beside it: rebuilt first, it would keep the old fight lines and, past
--   24 h, never be rebuilt again);
-- - corrections re-analyze a session only while its files are all there (as versions and roles do);
-- - the files go 7 days and 1 hour after upload (apps/worker RETAIN_MS): a re-analysis claimed just
--   before 7 days finishes before its files go (purge_overdue, at 7 days and 2 hours, keeps its margin).

create or replace function public.claim_session_analysis(
  p_version text, p_quiet interval default '30 seconds', p_lease interval default '15 minutes', p_only uuid[] default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select s.id into v
  from public.sessions s
  left join public.reports p on p.session_id = s.id
  where s.deleted_at is null
    -- only the last week can need an analysis (files go 7 days after upload; a new upload is recent): the
    -- index on last_upload_at keeps this scan the size of a week, not of the whole history
    and s.last_upload_at > now() - interval '7 days 1 hour'
    and (p_only is null or s.id = any(p_only))
    and coalesce(p.claimed_until, '-infinity') < now()
    and (
         p.generated_at is null
      or s.last_upload_at > p.generated_at
      -- corrections, roles and analysis versions re-analyze only while every file of the session is there
      or ((coalesce(p.corrections_at, '-infinity') > p.generated_at
           or coalesce(s.roles_at, '-infinity') > p.generated_at
           or p.analysis_version is distinct from p_version)
          and s.last_upload_at > now() - interval '7 days'
          and not exists (select 1 from public.recordings r where r.session_id = s.id and r.purged_at is not null))
    )
    and (s.last_upload_at <= now() - p_quiet or coalesce(p.attempt_at, '-infinity') < now() - interval '10 minutes')
    and not (
         coalesce(p.attempts, 0) >= 3
     and p.attempt_at > s.last_upload_at
     and p.attempt_at > coalesce(s.roles_at, '-infinity')
    )
  order by
    (p.generated_at is null or s.last_upload_at > p.generated_at
      or coalesce(s.roles_at, '-infinity') > p.generated_at
      or coalesce(p.corrections_at, '-infinity') > p.generated_at) desc,
    s.last_upload_at desc
  limit 1
  for update of s skip locked;
  if v is not null then
    insert into public.reports (session_id, attempts, attempt_at, claimed_until) values (v, 1, now(), now() + p_lease)
    on conflict (session_id) do update
      set attempts = public.reports.attempts + 1, attempt_at = now(), claimed_until = now() + p_lease;
  end if;
  return v;
end $$;

create or replace function public.claim_battle_rebuild(p_version text, p_lease interval default '15 minutes', p_only uuid[] default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select b.id into v
  from public.battles b
  where b.attempts < 3
    and (p_only is null or b.id = any(p_only))
    and coalesce(b.claimed_until, '-infinity') < now()
    -- open 24 h after it was created (its sessions come in); then only a new analysis version rebuilds it,
    -- for a week, while every recording of its sessions is still there and once its sessions carry the new
    -- version (a failed session analysis carries it too: it never blocks its battle)
    and (
         b.created_at > now() - interval '24 hours'
      or (b.report_version is distinct from p_version
          and b.created_at > now() - interval '7 days'
          and not exists (select 1 from public.battle_sessions l join public.recordings r on r.session_id = l.session_id
                          where l.battle_id = b.id and r.purged_at is not null)
          and not exists (select 1 from public.battle_sessions l
                          join public.sessions s on s.id = l.session_id
                          left join public.reports r on r.session_id = s.id
                          where l.battle_id = b.id and s.deleted_at is null and r.analysis_version is distinct from p_version))
    )
    and exists (select 1 from public.battle_sessions l where l.battle_id = b.id)
    and (
         b.report_at is null
      or b.report_version is distinct from p_version
      or exists (
            select 1 from public.battle_sessions l
            join public.sessions s on s.id = l.session_id
            left join public.reports r on r.session_id = s.id
            where l.battle_id = b.id and (r.generated_at > b.report_at or s.deleted_at > b.report_at))
    )
  order by (b.report_at is null or b.report_version is not distinct from p_version) desc, b.end_at desc
  limit 1
  for update of b skip locked;
  if v is not null then
    update public.battles set attempts = attempts + 1, attempt_at = now(), claimed_until = now() + p_lease where id = v;
  end if;
  return v;
end $$;
