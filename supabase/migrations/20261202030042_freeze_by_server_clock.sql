-- The 24 h count on the server's clock, not the fight's (a PC with a wrong clock made a fight look
-- old): a battle freezes 24 h after it was created (its first upload); files go 24 h after their upload.
alter table public.battles add column if not exists created_at timestamptz;
update public.battles set created_at = coalesce(least(updated_at, start_at), start_at) where created_at is null;
alter table public.battles alter column created_at set default now();
alter table public.battles alter column created_at set not null;
create index if not exists recordings_purge_upload on public.recordings (uploaded_at) where purged_at is null;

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
    -- frozen 24 h after it was created: the files are gone, a rebuild would only make it worse
    and b.created_at > now() - interval '24 hours'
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

-- null: the fight's battle froze (24 h after it was created) and this session was not in it: ignored,
-- no duplicate. A link the session already had comes back; the frozen battle does not change.
create or replace function public.link_fight(
  p_session uuid, p_index int, p_server text, p_cluster text, p_start timestamptz, p_end timestamptz,
  p_fight jsonb, p_prefer uuid[], p_gap interval default '2 minutes'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_created timestamptz; v_mine boolean;
begin
  -- without a known map a fight is never merged (unknown = not the same)
  if p_cluster is not null then
    perform pg_advisory_xact_lock(hashtext('battle-place:' || p_cluster));
    select b.id, b.created_at, b.id = any(coalesce(p_prefer, '{}')) into v, v_created, v_mine
    from public.battles b
    where b.cluster = p_cluster
      and b.start_at <= p_end + p_gap and b.end_at >= p_start - p_gap
      and (p_server is null or b.server is null or b.server = p_server)
    order by (b.id = any(coalesce(p_prefer, '{}'))) desc,
             (least(p_end, b.end_at) - greatest(p_start, b.start_at)) desc
    limit 1;
  end if;
  if v is not null and v_created < now() - interval '24 hours' then
    if not v_mine then
      return null;
    end if;
  elsif v is null then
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
