-- A fight without a known map joins another map's battle only when their fighting really overlaps: the
-- 2 min slack let a zerg's next fight (another map, the same people, minutes later) into the last one.
create or replace function public.link_fight(
  p_session uuid, p_index int, p_server text, p_cluster text, p_start timestamptz, p_end timestamptz,
  p_fight jsonb, p_prefer uuid[], p_gap interval default '2 minutes'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_created timestamptz; v_mine boolean;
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
    -- a battle found without its map learns it from this fight
    update public.battles
    set start_at = least(start_at, p_start), end_at = greatest(end_at, p_end),
        cluster = coalesce(cluster, p_cluster), server = coalesce(server, p_server)
    where id = v;
  end if;
  insert into public.battle_sessions (battle_id, session_id, battle_index, fight)
  values (v, p_session, p_index, p_fight)
  on conflict (session_id, battle_index) do update set battle_id = excluded.battle_id, fight = excluded.fight;
  -- the span of the fighting of its sessions, when every one of them says it (lines saved from now on)
  update public.battles b
  set start_at = r.s, end_at = r.e
  from (
    select min((bs.fight->>'start')::timestamptz) s, max((bs.fight->>'end')::timestamptz) e,
           bool_and(bs.fight ? 'start' and bs.fight ? 'end') complete
    from public.battle_sessions bs where bs.battle_id = v
  ) r
  where b.id = v and r.complete and b.created_at >= now() - interval '24 hours';
  return v;
end $$;
revoke all on function public.link_fight(uuid, int, text, text, timestamptz, timestamptz, jsonb, uuid[], interval) from public, anon, authenticated;
grant execute on function public.link_fight(uuid, int, text, text, timestamptz, timestamptz, jsonb, uuid[], interval) to service_role;
