-- A session deleted after its battle's rebuild window (24 h, or the week of a new version) stayed in the
-- battle's public report: the deletion clause below was reached only inside that window. Now a deletion
-- newer than the report takes the battle at any age; the worker rebuilds it from the remaining sessions,
-- copies the biggest one's own report when the recordings are gone, or hides the report.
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
    -- version (a failed session analysis carries it too: it never blocks its battle); a session deleted
    -- after the report rebuilds it at any age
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
      or exists (select 1 from public.battle_sessions l
                 join public.sessions s on s.id = l.session_id
                 where l.battle_id = b.id and s.deleted_at > b.report_at)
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
