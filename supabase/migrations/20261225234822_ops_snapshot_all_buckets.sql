-- The hourly snapshot measured only the recordings bucket (20261204141833_recordings_7_days): the reports
-- bucket (every session's and battle's gzipped report, its sides, kept for good) never showed, and the free
-- plan's 1 GB is for all buckets together (2026-12-24 review, S2). Now the snapshot keeps reports_storage and
-- storage_total (every bucket, with each one's bytes), and how many battles of the last 24 h were claimed for a
-- build 6 times or more (battles.rebuilds, counted builds only) and how many the watchdog parked (battles.parked_at;
-- both from battle_rebuild_budget.sql: apply that one first). battles_failing still counts every battle at 3
-- tries, parked or not.
-- ops_health gains `warnings`: all buckets past 70% of 1 GB, the database past 70% of 500 MB, battles rebuilt
-- often. Functions replaced, nothing dropped.

create or replace function public.ops_snapshot() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'tables_bytes', (select jsonb_object_agg(c.relname, pg_total_relation_size(c.oid))
                     from pg_class c join pg_namespace n on n.oid = c.relnamespace
                     where n.nspname = 'public' and c.relkind = 'r'),
    -- the recordings bucket (the name kept: the size trend reads it since 2026-12-02)
    'storage', (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum((o.metadata->>'size')::bigint), 0))
                from storage.objects o where o.bucket_id = 'recordings'),
    -- the reports bucket: sessions' and battles' reports and their sides
    'reports_storage', (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum((o.metadata->>'size')::bigint), 0))
                        from storage.objects o where o.bucket_id = 'reports'),
    -- every bucket together (the plan's limit is for all of them), and each one's bytes
    'storage_total', (select jsonb_build_object(
                         'files', coalesce(sum(t.files), 0),
                         'bytes', coalesce(sum(t.bytes), 0),
                         'by_bucket', coalesce(jsonb_object_agg(t.bucket_id, t.bytes), '{}'::jsonb))
                      from (select o.bucket_id, count(*) files, coalesce(sum((o.metadata->>'size')::bigint), 0) bytes
                            from storage.objects o group by o.bucket_id) t),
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
      -- parked by the watchdog (their build held the worker): never built again by themselves
      'battles_parked', (select count(*) from public.battles b where b.parked_at is not null and b.created_at > now() - interval '7 days'),
      -- claimed for a counted build 6+ times in their 24 h (claim_battle_rebuild's budget then waits an hour each)
      'battles_rebuilt_often', (select count(*) from public.battles b
                                where b.rebuilds >= 6 and b.rebuilds_since > now() - interval '24 hours'),
      'killboard_pending', (select count(*) from public.battles where verified_at is null and verify_at is not null),
      -- recordings stay 7 days: overdue past 7 days and 2 hours
      'purge_overdue', (select count(*) from public.recordings where purged_at is null and uploaded_at < now() - interval '7 days 2 hours'))
  ) into d;
  insert into public.ops_snapshots (at, data) values (now(), d) on conflict (at) do nothing;
  return d;
end;
$$;
revoke all on function public.ops_snapshot() from public, anon, authenticated;
grant execute on function public.ops_snapshot() to service_role;

-- the summary to read first, now with the warning signs of the last snapshot
create or replace function public.ops_health() returns jsonb
language sql stable security definer set search_path = '' as $$
  with last as (select s.at, s.data from public.ops_snapshots s order by s.at desc limit 1)
  select jsonb_build_object(
    'now', now(),
    'snapshot', (select jsonb_build_object('at', l.at, 'data', l.data) from last l),
    -- the free plan's limits (docs/observability.md): 1 GB of storage for every bucket, 500 MB of database
    'warnings', (select coalesce(jsonb_agg(w.x), '[]'::jsonb) from last l
                 cross join lateral (values
                   (case when coalesce((l.data->'storage_total'->>'bytes')::bigint, 0) > 0.7 * 1073741824
                         then jsonb_build_object('sign', 'storage_over_70pct', 'bytes', (l.data->'storage_total'->>'bytes')::bigint,
                                                 'limit_bytes', 1073741824, 'by_bucket', l.data->'storage_total'->'by_bucket') end),
                   (case when coalesce((l.data->>'db_bytes')::bigint, 0) > 0.7 * 524288000
                         then jsonb_build_object('sign', 'db_over_70pct', 'bytes', (l.data->>'db_bytes')::bigint,
                                                 'limit_bytes', 524288000) end),
                   (case when coalesce((l.data->'queues'->>'battles_rebuilt_often')::int, 0) > 0
                         then jsonb_build_object('sign', 'battles_rebuilt_often',
                                                 'battles', (l.data->'queues'->>'battles_rebuilt_often')::int) end)
                 ) w(x)
                 where w.x is not null),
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
