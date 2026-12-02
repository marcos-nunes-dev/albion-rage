-- Recordings are kept whole on the server for 24 h after their fight (the user's decision, 2026-12-02):
-- time for every player of the fight to upload, and to reprocess after a bug fix. Then the worker
-- removes the file from storage and marks the row (purged_at); the reports stay, and each player keeps
-- the full recording on their PC. A battle freezes 24 h after its fight: no rebuild (it would be worse
-- without the files) and a late upload of the same fight is ignored (no duplicate, no change).

alter table public.recordings add column if not exists purged_at timestamptz;
create index if not exists recordings_to_purge on public.recordings (end_at) where purged_at is null;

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
    and s.last_upload_at is not null
    and (p_only is null or s.id = any(p_only))
    and coalesce(p.claimed_until, '-infinity') < now()
    and (
         p.generated_at is null
      or s.last_upload_at > p.generated_at
      or coalesce(p.corrections_at, '-infinity') > p.generated_at
      -- roles and analysis versions re-analyze only while the files are still there
      or (coalesce(s.roles_at, '-infinity') > p.generated_at and s.last_upload_at > now() - interval '24 hours')
      or (p.analysis_version is distinct from p_version and s.last_upload_at > now() - interval '24 hours')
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
    -- frozen 24 h after its fight: the files are gone, a rebuild would only make it worse
    and b.end_at > now() - interval '24 hours'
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

-- null: the fight is late (24 h past its end, or its battle is frozen) and is not linked
create or replace function public.link_fight(
  p_session uuid, p_index int, p_server text, p_cluster text, p_start timestamptz, p_end timestamptz,
  p_fight jsonb, p_prefer uuid[], p_gap interval default '2 minutes'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_end timestamptz;
begin
  if p_end < now() - interval '24 hours' then
    return null;
  end if;
  -- without a known map a fight is never merged (unknown = not the same)
  if p_cluster is not null then
    perform pg_advisory_xact_lock(hashtext('battle-place:' || p_cluster));
    select b.id, b.end_at into v, v_end
    from public.battles b
    where b.cluster = p_cluster
      and b.start_at <= p_end + p_gap and b.end_at >= p_start - p_gap
      and (p_server is null or b.server is null or b.server = p_server)
    order by (b.id = any(coalesce(p_prefer, '{}'))) desc,
             (least(p_end, b.end_at) - greatest(p_start, b.start_at)) desc
    limit 1;
    if v is not null and v_end < now() - interval '24 hours' and not (v = any(coalesce(p_prefer, '{}'))) then
      return null;
    end if;
  end if;
  if v is null then
    insert into public.battles (server, cluster, start_at, end_at, listed)
    values (p_server, p_cluster, p_start, p_end, true) returning id into v;
  else
    update public.battles set start_at = least(start_at, p_start), end_at = greatest(end_at, p_end) where id = v;
  end if;
  insert into public.battle_sessions (battle_id, session_id, battle_index, fight)
  values (v, p_session, p_index, p_fight)
  on conflict (session_id, battle_index) do update set battle_id = excluded.battle_id, fight = excluded.fight;
  return v;
end $$;

notify pgrst, 'reload schema';
