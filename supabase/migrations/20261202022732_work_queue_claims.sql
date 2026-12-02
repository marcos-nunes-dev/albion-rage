-- The worker's queues, ready for many fights at once and for several workers side by side:
--  * a session's last upload kept on the session (the queue no longer aggregates every recording);
--  * claim_* hand one job to one worker (FOR UPDATE SKIP LOCKED + a lease that a crashed worker lets expire);
--  * new data first, version re-analyses last, the newest first;
--  * a session that never goes quiet (dozens of recorders uploading in turns) is still analyzed every few minutes;
--  * link_fight finds-or-creates a fight's battle under a lock per map: two workers never create it twice.

alter table public.sessions add column if not exists last_upload_at timestamptz;
update public.sessions s set last_upload_at = (select max(r.uploaded_at) from public.recordings r where r.session_id = s.id)
where last_upload_at is null;
create index if not exists sessions_last_upload on public.sessions (last_upload_at desc) where deleted_at is null;

create or replace function public.touch_session_upload() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions set last_upload_at = new.uploaded_at
  where id = new.session_id and (last_upload_at is null or last_upload_at < new.uploaded_at);
  return new;
end $$;
revoke all on function public.touch_session_upload() from public, anon, authenticated;
drop trigger if exists recordings_touch_session on public.recordings;
create trigger recordings_touch_session after insert or update of uploaded_at on public.recordings
for each row execute function public.touch_session_upload();

alter table public.reports add column if not exists claimed_until timestamptz;
alter table public.battles add column if not exists claimed_until timestamptz;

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
      or coalesce(s.roles_at, '-infinity') > p.generated_at
      or (p.analysis_version is distinct from p_version and s.last_upload_at > now() - interval '30 days')
    )
    and (s.last_upload_at <= now() - p_quiet or coalesce(p.attempt_at, '-infinity') < now() - interval '3 minutes')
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
revoke all on function public.claim_session_analysis(text, interval, interval, uuid[]) from public, anon, authenticated;
grant execute on function public.claim_session_analysis(text, interval, interval, uuid[]) to service_role;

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
    and exists (select 1 from public.battle_sessions l where l.battle_id = b.id)
    and (
         b.report_at is null
      or (b.report_version is distinct from p_version and b.end_at > now() - interval '30 days')
      or (b.end_at > now() - interval '30 days' and exists (
            select 1 from public.battle_sessions l
            join public.sessions s on s.id = l.session_id
            left join public.reports r on r.session_id = s.id
            where l.battle_id = b.id and (r.generated_at > b.report_at or s.deleted_at > b.report_at)))
    )
  order by (b.report_at is null or b.report_version is not distinct from p_version) desc, b.end_at desc
  limit 1
  for update of b skip locked;
  if v is not null then
    update public.battles set attempts = attempts + 1, attempt_at = now(), claimed_until = now() + p_lease where id = v;
  end if;
  return v;
end $$;
revoke all on function public.claim_battle_rebuild(text, interval, uuid[]) from public, anon, authenticated;
grant execute on function public.claim_battle_rebuild(text, interval, uuid[]) to service_role;

create or replace function public.link_fight(
  p_session uuid, p_index int, p_server text, p_cluster text, p_start timestamptz, p_end timestamptz,
  p_fight jsonb, p_prefer uuid[], p_gap interval default '2 minutes'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  -- without a known map a fight is never merged (unknown = not the same)
  if p_cluster is not null then
    perform pg_advisory_xact_lock(hashtext('battle-place:' || p_cluster));
    select b.id into v
    from public.battles b
    where b.cluster = p_cluster
      and b.start_at <= p_end + p_gap and b.end_at >= p_start - p_gap
      and (p_server is null or b.server is null or b.server = p_server)
    order by (b.id = any(coalesce(p_prefer, '{}'))) desc,
             (least(p_end, b.end_at) - greatest(p_start, b.start_at)) desc
    limit 1;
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
revoke all on function public.link_fight(uuid, int, text, text, timestamptz, timestamptz, jsonb, uuid[], interval) from public, anon, authenticated;
grant execute on function public.link_fight(uuid, int, text, text, timestamptz, timestamptz, jsonb, uuid[], interval) to service_role;

notify pgrst, 'reload schema';
