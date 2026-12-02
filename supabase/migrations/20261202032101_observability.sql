-- Observability: what ran, how long, what failed, how much is used, kept in the database so it can be
-- read with SQL (by people and by Claude in later sessions; see docs/observabilidade.md).
--  ops_runs       one row per job or event: the worker's jobs and heartbeats, the site's errors and
--                 report renders, the app's starts and errors
--  ops_snapshots  the system once an hour: database and storage sizes, uploads (whole/light), sessions,
--                 battles, queues, app versions in use
--  ops_health()   the summary to read first; ops_daily the day by day

create table if not exists public.ops_runs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  service text not null check (service in ('worker', 'web', 'app')),
  kind text not null check (length(kind) between 1 and 40),
  ref text check (length(ref) <= 120),
  ok boolean not null default true,
  duration_ms integer,
  detail jsonb not null default '{}' check (pg_column_size(detail) < 8192),
  version text check (length(version) <= 40),
  user_id uuid
);
create index if not exists ops_runs_at on public.ops_runs (at desc);
create index if not exists ops_runs_kind_at on public.ops_runs (service, kind, at desc);
create index if not exists ops_runs_failed on public.ops_runs (at desc) where not ok;
alter table public.ops_runs enable row level security;
-- no policy: the worker writes with its service key; the site and the apps only through ops_report

-- the site and the apps report here (bounded per minute: a looping client cannot fill the table)
create or replace function public.ops_report(
  p_service text, p_kind text, p_ok boolean default true, p_ref text default null,
  p_duration_ms integer default null, p_detail jsonb default '{}', p_version text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_limit int := case when auth.uid() is null then 300 else 30 end;
  v_recent int;
begin
  if p_service not in ('web', 'app') then
    raise exception 'service' using errcode = '22023';
  end if;
  select count(*) into v_recent from public.ops_runs r
  where r.at > now() - interval '1 minute' and r.service = p_service
    and (r.user_id = auth.uid() or (auth.uid() is null and r.user_id is null));
  if v_recent >= v_limit then
    return;
  end if;
  insert into public.ops_runs (service, kind, ok, ref, duration_ms, detail, version, user_id)
  values (p_service, left(p_kind, 40), coalesce(p_ok, true), left(p_ref, 120), p_duration_ms,
          case when pg_column_size(coalesce(p_detail, '{}'::jsonb)) < 8000 then coalesce(p_detail, '{}'::jsonb) else '{"truncated":true}'::jsonb end,
          left(p_version, 40), auth.uid());
end;
$$;
revoke all on function public.ops_report(text, text, boolean, text, integer, jsonb, text) from public;
grant execute on function public.ops_report(text, text, boolean, text, integer, jsonb, text) to anon, authenticated, service_role;

create table if not exists public.ops_snapshots (
  at timestamptz primary key default now(),
  data jsonb not null
);
alter table public.ops_snapshots enable row level security;

-- the system now (taken by the worker once an hour)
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
      'battles_pending', (select count(*) from public.battles where report_at is null and created_at > now() - interval '24 hours'),
      'battles_failing', (select count(*) from public.battles where attempts >= 3 and created_at > now() - interval '24 hours'),
      'killboard_pending', (select count(*) from public.battles where verified_at is null and verify_at is not null),
      'purge_overdue', (select count(*) from public.recordings where purged_at is null and uploaded_at < now() - interval '26 hours'))
  ) into d;
  insert into public.ops_snapshots (at, data) values (now(), d) on conflict (at) do nothing;
  return d;
end;
$$;
revoke all on function public.ops_snapshot() from public, anon, authenticated;
grant execute on function public.ops_snapshot() to service_role;

-- day by day, per service and kind
create or replace view public.ops_daily with (security_invoker = true) as
select date_trunc('day', at) as day, service, kind,
       count(*) as runs,
       count(*) filter (where not ok) as failed,
       round(avg(duration_ms)) as avg_ms,
       percentile_cont(0.95) within group (order by duration_ms) as p95_ms,
       max(duration_ms) as max_ms,
       max((detail->>'rss_mb')::numeric) as max_rss_mb
from public.ops_runs
group by 1, 2, 3;
revoke all on public.ops_daily from anon, authenticated;

-- the summary to read first: the last snapshot, the last 24 h of jobs and errors, the heartbeats
create or replace function public.ops_health() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'now', now(),
    'snapshot', (select jsonb_build_object('at', s.at, 'data', s.data) from public.ops_snapshots s order by s.at desc limit 1),
    'jobs_24h', (select coalesce(jsonb_agg(j order by j.service, j.kind), '[]'::jsonb) from (
                   select service, kind, count(*) runs, count(*) filter (where not ok) failed,
                          round(avg(duration_ms)) avg_ms, max(duration_ms) max_ms,
                          max((detail->>'rss_mb')::numeric) max_rss_mb
                   from public.ops_runs where at > now() - interval '24 hours' group by 1, 2) j),
    'errors_24h', (select coalesce(jsonb_agg(e order by e.last desc), '[]'::jsonb) from (
                     select service, kind, left(coalesce(detail->>'error', detail->>'message', ''), 160) error,
                            count(*) times, max(at) last, max(ref) example_ref, max(version) version
                     from public.ops_runs where not ok and at > now() - interval '24 hours'
                     group by 1, 2, 3 order by max(at) desc limit 30) e),
    'worker_last_heartbeat', (select jsonb_build_object('at', at, 'detail', detail) from public.ops_runs
                              where service = 'worker' and kind = 'heartbeat' order by at desc limit 1),
    'web_last_heartbeat', (select jsonb_build_object('at', at, 'detail', detail) from public.ops_runs
                           where service = 'web' and kind = 'heartbeat' order by at desc limit 1),
    'apps_24h', (select jsonb_build_object('starts', count(*), 'accounts', count(distinct user_id),
                        'versions', coalesce((select jsonb_object_agg(v, n) from (
                           select coalesce(version, '?') v, count(distinct user_id) n from public.ops_runs
                           where service = 'app' and kind = 'start' and at > now() - interval '24 hours' group by 1) x), '{}'::jsonb))
                 from public.ops_runs where service = 'app' and kind = 'start' and at > now() - interval '24 hours')
  )
$$;
revoke all on function public.ops_health() from public, anon, authenticated;
grant execute on function public.ops_health() to service_role;

notify pgrst, 'reload schema';
