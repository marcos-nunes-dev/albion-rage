-- Pending and failing battles count only battles with sessions (a battle left without any is not waiting).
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
      'battles_pending', (select count(*) from public.battles b where b.report_at is null and b.created_at > now() - interval '24 hours'
                          and exists (select 1 from public.battle_sessions l where l.battle_id = b.id)),
      'battles_failing', (select count(*) from public.battles b where b.attempts >= 3 and b.created_at > now() - interval '24 hours'
                          and exists (select 1 from public.battle_sessions l where l.battle_id = b.id)),
      'killboard_pending', (select count(*) from public.battles where verified_at is null and verify_at is not null),
      'purge_overdue', (select count(*) from public.recordings where purged_at is null and uploaded_at < now() - interval '26 hours'))
  ) into d;
  insert into public.ops_snapshots (at, data) values (now(), d) on conflict (at) do nothing;
  return d;
end;
$$;
