-- A session's fight joins a battle by its fighting (the worker now sends the first to last engagement,
-- not the recorders' whole stay in the map) and, when one side does not know its map (an app opened
-- inside the map never learns it), by 5+ of the same players at the same time. The battle's span is
-- rebuilt from its sessions' fights. Seen 2026-12-04: a fight of 00:48 put into the battle of 00:34 of
-- the same map (the stay began at 00:25), and the same fights listed twice (one recorder without a map).

-- how many players of a fight line were also in a battle's linked fights
create or replace function public.battle_shared_players(p_battle uuid, p_fight jsonb) returns int
language sql stable set search_path = '' as $$
  select count(distinct mine.name)::int
  from (select p->>'name' as name from jsonb_array_elements(coalesce(p_fight->'players', '[]'::jsonb)) p) mine
  where mine.name is not null and exists (
    select 1 from public.battle_sessions bs, jsonb_array_elements(coalesce(bs.fight->'players', '[]'::jsonb)) o
    where bs.battle_id = p_battle and o->>'name' = mine.name
  )
$$;
revoke all on function public.battle_shared_players(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.battle_shared_players(uuid, jsonb) to service_role;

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
      or ((p_cluster is null or b.cluster is null)
          and (b.id = any(coalesce(p_prefer, '{}')) or public.battle_shared_players(b.id, p_fight) >= 5))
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
