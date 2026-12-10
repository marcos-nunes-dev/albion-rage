-- A battle's span decides which later fights join it and which recordings its report reads. A session
-- joining a battle that other sessions are already in no longer stretches that span (its own times come
-- from the recorder's PC): only a battle this session alone is in takes its fighting's span, as before.
-- It still learns a map or server it did not know.
create or replace function public.link_fight(
  p_session uuid, p_index int, p_server text, p_cluster text, p_start timestamptz, p_end timestamptz,
  p_fight jsonb, p_prefer uuid[], p_gap interval default '2 minutes'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_created timestamptz; v_mine boolean; v_others boolean;
begin
  -- one lock for every map: a fight without a known map may join a battle of any map
  perform pg_advisory_xact_lock(hashtext('battle-place'));
  select b.id, b.created_at, b.id = any(coalesce(p_prefer, '{}')) into v, v_created, v_mine
  from public.battles b
  where b.start_at <= p_end + p_gap and b.end_at >= p_start - p_gap
    and (p_server is null or b.server is null or b.server = p_server)
    and (
      (p_cluster is not null and b.cluster = p_cluster)
      -- one side without its map: the same fight only with the same people in it (or its own battle)
      -- and fighting at the same moment (no 2 min slack: a zerg that moves on fights the next map's fight
      -- with the same people within minutes; nobody is in two maps at once)
      or ((p_cluster is null or b.cluster is null)
          and (b.id = any(coalesce(p_prefer, '{}'))
               or (b.start_at <= p_end and b.end_at >= p_start and public.battle_shared_players(b.id, p_fight) >= 5)))
    )
  order by (b.id = any(coalesce(p_prefer, '{}'))) desc,
           (b.cluster is not distinct from p_cluster) desc,
           (least(p_end, b.end_at) - greatest(p_start, b.start_at)) desc
  limit 1;
  if v is not null and v_created < now() - interval '24 hours' then
    if not v_mine then
      return null;
    end if;
  elsif v is null then
    insert into public.battles (server, cluster, start_at, end_at, listed)
    values (p_server, p_cluster, p_start, p_end, true) returning id into v;
  else
    select exists (select 1 from public.battle_sessions bs where bs.battle_id = v and bs.session_id <> p_session)
    into v_others;
    -- a battle found without its map learns it from this fight; its span only when nobody else is in it
    update public.battles
    set start_at = case when v_others then start_at else least(start_at, p_start) end,
        end_at = case when v_others then end_at else greatest(end_at, p_end) end,
        cluster = coalesce(cluster, p_cluster), server = coalesce(server, p_server)
    where id = v;
  end if;
  insert into public.battle_sessions (battle_id, session_id, battle_index, fight)
  values (v, p_session, p_index, p_fight)
  on conflict (session_id, battle_index) do update set battle_id = excluded.battle_id, fight = excluded.fight;
  -- the span of the fighting of its only session (its lines saved with start and end); a battle other
  -- sessions are in keeps the span it has
  update public.battles b
  set start_at = r.s, end_at = r.e
  from (
    select min((bs.fight->>'start')::timestamptz) s, max((bs.fight->>'end')::timestamptz) e,
           bool_and(bs.fight ? 'start' and bs.fight ? 'end') complete,
           count(distinct bs.session_id) sessions
    from public.battle_sessions bs where bs.battle_id = v
  ) r
  where b.id = v and r.complete and r.sessions = 1 and b.created_at >= now() - interval '24 hours';
  return v;
end $$;
revoke all on function public.link_fight(uuid, int, text, text, timestamptz, timestamptz, jsonb, uuid[], interval) from public, anon, authenticated;
grant execute on function public.link_fight(uuid, int, text, text, timestamptz, timestamptz, jsonb, uuid[], interval) to service_role;
