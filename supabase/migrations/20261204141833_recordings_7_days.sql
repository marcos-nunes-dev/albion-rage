-- Recordings are kept 7 days (was 24 h): a new analysis version re-analyzes the last week's sessions and
-- rebuilds their battles. Only when every recording of the session (of every session of the battle) is
-- still there: an older one, its files already gone, would fail ("nenhuma gravação legível") or come out
-- partial, so it keeps the report it has. New sessions still join a battle only in its first 24 h
-- (link_fight, unchanged). The health counters follow the new window.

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
      or coalesce(p.corrections_at, '-infinity') > p.generated_at
      -- roles and analysis versions re-analyze only while every file of the session is still there
      or ((coalesce(s.roles_at, '-infinity') > p.generated_at or p.analysis_version is distinct from p_version)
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
    -- for a week, and only while every recording of its sessions is still there
    and (
         b.created_at > now() - interval '24 hours'
      or (b.report_version is distinct from p_version
          and b.created_at > now() - interval '7 days'
          and not exists (select 1 from public.battle_sessions l join public.recordings r on r.session_id = l.session_id
                          where l.battle_id = b.id and r.purged_at is not null))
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

create or replace function public.ops_snapshot() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'tables_bytes', (select jsonb_object_agg(c.relname, pg_total_relation_size(c.oid))
                     from pg_class c join pg_namespace n on n.oid = c.relnamespace
                     where n.nspname = 'public' and c.relkind = 'r'),
    'storage', (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum((o.metadata->>'size')::bigint), 0))
                from storage.objects o where o.bucket_id = 'recordings'),
    'uploads_24h', (select jsonb_build_object(
                      'files', count(*),
                      'light', count(*) filter (where coalesce((r.meta->>'light')::boolean, false)),
                      'bytes', coalesce(sum((o.metadata->>'size')::bigint), 0),
                      'light_bytes', coalesce(sum((o.metadata->>'size')::bigint) filter (where coalesce((r.meta->>'light')::boolean, false)), 0),
                      'accounts', count(distinct r.user_id),
                      'sessions', count(distinct r.session_id))
                    from public.recordings r
                    left join storage.objects o on o.bucket_id = 'recordings' and o.name = r.storage_path
                    where r.uploaded_at > now() - interval '24 hours'),
    'app_versions_24h', (select coalesce(jsonb_object_agg(v, n), '{}'::jsonb) from (
                           select coalesce(r.meta->>'appVersion', '?') v, count(distinct r.user_id) n
                           from public.recordings r where r.uploaded_at > now() - interval '24 hours' group by 1) x),
    'sessions', jsonb_build_object(
      'total', (select count(*) from public.sessions),
      'opened_24h', (select count(*) from public.sessions where opened_at > now() - interval '24 hours'),
      'uploading_1h', (select count(*) from public.sessions where last_upload_at > now() - interval '1 hour')),
    'recorders_live', (select count(*) from public.session_presence where updated_at > now() - interval '2 minutes'),
    'battles', jsonb_build_object(
      'total', (select count(*) from public.battles),
      'created_24h', (select count(*) from public.battles where created_at > now() - interval '24 hours'),
      'listed', (select count(*) from public.battles where listed),
      'max_players_24h', (select coalesce(max(players), 0) from public.battles where created_at > now() - interval '24 hours'),
      'max_kills_24h', (select coalesce(max(kills), 0) from public.battles where created_at > now() - interval '24 hours')),
    'queues', jsonb_build_object(
      'sessions_stale', (select count(*) from public.sessions s join public.reports p on p.session_id = s.id
                         where s.deleted_at is null and s.last_upload_at > p.generated_at),
      'sessions_failing', (select count(*) from public.reports where attempts >= 3),
      -- battles can be rebuilt for a week now (a new analysis version)
      'battles_pending', (select count(*) from public.battles b where b.report_at is null and b.created_at > now() - interval '7 days'
                          and exists (select 1 from public.battle_sessions l where l.battle_id = b.id)),
      'battles_failing', (select count(*) from public.battles b where b.attempts >= 3 and b.created_at > now() - interval '7 days'
                          and exists (select 1 from public.battle_sessions l where l.battle_id = b.id)),
      'killboard_pending', (select count(*) from public.battles where verified_at is null and verify_at is not null),
      -- recordings stay 7 days: overdue past 7 days and 2 hours
      'purge_overdue', (select count(*) from public.recordings where purged_at is null and uploaded_at < now() - interval '7 days 2 hours'))
  ) into d;
  insert into public.ops_snapshots (at, data) values (now(), d) on conflict (at) do nothing;
  return d;
end;
$$;
