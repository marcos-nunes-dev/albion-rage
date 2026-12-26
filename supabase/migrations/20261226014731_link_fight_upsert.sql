-- linkBattles cleared every link of a session before linking its fights again: while they were gone another session's
-- link_fight did not see this one (and could make a second battle of the same fight), and unlistOrphans could take
-- its battles off the list (2026-12-25 review, S5). Now each line is replaced in place (upsert, seen_at nulled as the
-- delete and insert did) and the worker removes only the lines left over. This session's own lines never score its
-- fight (its old line would match itself). The single-session span moves to battle_single_span, run for the battle
-- the line went to and for the one it left. link_fight keeps its signature: replaced in place.

-- A battle with one session: the span of that session's fighting (its lines saved with start and end), its anchor
-- with it; a battle other sessions are in keeps the span it has. Frozen battles (24 h) are left as they are.
create or replace function public.battle_single_span(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.battles b
  set start_at = greatest(r.s, r.e - interval '2 hours'), end_at = r.e,
      anchor_start = greatest(r.s, r.e - interval '2 hours'), anchor_end = r.e
  from (
    select min(case when public.is_iso_time(bs.fight->>'start') then (bs.fight->>'start')::timestamptz end) s,
           max(case when public.is_iso_time(bs.fight->>'end') then (bs.fight->>'end')::timestamptz end) e,
           bool_and(public.is_iso_time(bs.fight->>'start') and public.is_iso_time(bs.fight->>'end')) complete,
           count(distinct bs.session_id) sessions
    from public.battle_sessions bs where bs.battle_id = p_battle
  ) r
  where b.id = p_battle and r.complete and r.sessions = 1 and b.created_at >= now() - interval '24 hours';
end $$;
revoke all on function public.battle_single_span(uuid) from public, anon, authenticated;
grant execute on function public.battle_single_span(uuid) to service_role;

create or replace function public.link_fight(
  p_session uuid, p_index int, p_server text, p_cluster text, p_start timestamptz, p_end timestamptz,
  p_fight jsonb, p_prefer uuid[], p_gap interval default '2 minutes', p_max_sessions int default 30
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v uuid; v_created timestamptz; v_mine boolean; v_others boolean; v_people int; v_map text; v_account uuid;
  v_top int; v_second int; v_old uuid;
  v_deaths jsonb := case when jsonb_typeof(p_fight->'deaths') = 'array' then p_fight->'deaths' else '[]'::jsonb end;
  v_players jsonb := case when jsonb_typeof(p_fight->'players') = 'array' then p_fight->'players' else '[]'::jsonb end;
begin
  -- one fight spans 2 hours at most (the longest battle so far: 36 min): a line claiming more would widen
  -- the battles it reaches and the recordings its report reads. Clamped to its end, never refused.
  if p_end - p_start > interval '2 hours' then
    p_start := p_end - interval '2 hours';
  end if;
  -- a fight that has not happened yet (the file's times come from the PC): no battle (a forged future fight would
  -- hold a map and an hour for the next 24 h); an hour of slack for a PC clock off
  if p_start > now() + interval '1 hour' then
    return null;
  end if;
  -- one lock for every map: a fight without a known map may join a battle of any map
  perform pg_advisory_xact_lock(hashtext('battle-place'));
  with
    mine_deaths as materialized (
      select d->>'victim' victim, d->>'by' killer, (d->>'at')::timestamptz t
      from (select d from jsonb_array_elements(v_deaths) d limit 2000) x
      where d->>'victim' is not null and d->>'by' is not null and public.is_iso_time(d->>'at')
    ),
    mine_players as materialized (
      select distinct p->>'name' name from (select p from jsonb_array_elements(v_players) p limit 1000) x where p->>'name' is not null
    ),
    candidates as materialized (
      select b.id, b.created_at, b.cluster, b.start_at, b.end_at, b.server
      from public.battles b
      where b.start_at <= p_end + p_gap and b.end_at >= p_start - p_gap
        and (p_server is null or b.server is null or b.server = p_server)
      -- this session's own battle and the ones on its map first: 50 wider battles never push them out
      order by (b.id = any(coalesce(p_prefer, '{}'))) desc, (b.cluster is not distinct from p_cluster) desc,
               (least(p_end, b.end_at) - greatest(p_start, b.start_at)) desc
      limit 50
    ),
    -- every candidate's deaths and players, expanded once; matched with this fight's by hash joins
    battle_deaths as materialized (
      -- the time checked once per death here, never inside the join
      select bs.battle_id, o->>'victim' victim, o->>'by' killer,
             case when public.is_iso_time(o->>'at') then (o->>'at')::timestamptz end t
      from candidates c
      -- this session's own lines never score it: its old line of this fight stays until the upsert below
      join public.battle_sessions bs on bs.battle_id = c.id and bs.session_id <> p_session
      -- a stored line read up to 2000 deaths (fightLine stores no more)
      cross join lateral (select o from jsonb_array_elements(case when jsonb_typeof(bs.fight->'deaths') = 'array' then bs.fight->'deaths' else '[]'::jsonb end) o limit 2000) od(o)
      -- deaths count on the same server only, at the same moment
      where p_server is not null and c.server = p_server and c.start_at <= p_end + p_gap and c.end_at >= p_start - p_gap
    ),
    death_scores as (
      select d.battle_id, count(distinct (m.victim, m.killer, m.t)) n
      from mine_deaths m
      join battle_deaths d on d.victim = m.victim and d.killer = m.killer
      where d.t is not null and abs(extract(epoch from (d.t - m.t))) <= 10
      group by d.battle_id
    ),
    battle_players as materialized (
      select distinct bs.battle_id, o->>'name' name
      from candidates c
      join public.battle_sessions bs on bs.battle_id = c.id and bs.session_id <> p_session
      -- and up to 1000 players
      cross join lateral (select o from jsonb_array_elements(case when jsonb_typeof(bs.fight->'players') = 'array' then bs.fight->'players' else '[]'::jsonb end) o limit 1000) op(o)
      -- the same gap as the candidates: a session whose fight follows the battle's within p_gap (the same people
      -- went on fighting) is scored, so it stretches the battle (2026-12-22 audit A-22-12: the 2nd session left end_at
      -- at the 1st one's end, 6 minutes short)
      where c.start_at <= p_end + p_gap and c.end_at >= p_start - p_gap
    ),
    player_scores as (
      select bp.battle_id, count(*) n from mine_players m join battle_players bp on bp.name = m.name group by bp.battle_id
    ),
    scored as (
      select c.*, c.id = any(coalesce(p_prefer, '{}')) mine, coalesce(ds.n, 0) deaths, coalesce(ps.n, 0) people
      from candidates c
      left join death_scores ds on ds.battle_id = c.id
      left join player_scores ps on ps.battle_id = c.id
    )
  select s.id, s.created_at, s.mine, s.people into v, v_created, v_mine, v_people
  from scored s
  where (p_cluster is not null and s.cluster = p_cluster)
     -- one side without its map: the same fight only with the same people in it (or its own battle)
     or ((p_cluster is null or s.cluster is null) and (s.mine or s.people >= 5))
     -- the same deaths on the same server: the same fight, whatever map a file says
     or s.deaths >= 3
  order by (s.mine and s.created_at < now() - interval '24 hours') desc,
           (s.created_at < now() - interval '24 hours' and not s.mine) asc,
           (s.deaths >= 3 or s.people >= 5) desc,
           s.mine desc,
           (s.cluster is not distinct from p_cluster) desc,
           (least(p_end, s.end_at) - greatest(p_start, s.start_at)) desc
  limit 1;
  if v is not null and v_created < now() - interval '24 hours' then
    if not v_mine then
      return null;
    end if;
  elsif v is null then
    insert into public.battles (server, cluster, start_at, end_at, anchor_start, anchor_end, listed)
    values (p_server, p_cluster, p_start, p_end, p_start, p_end, true) returning id into v;
  else
    -- a battle takes the sessions of its first p_max_sessions accounts, at most 3 of each account; a session
    -- already in it (now or before) always comes back. Counted by account, never by session: one account (60
    -- sessions a day) filled the 30 places and every other recorder of the fight got null (2026-12-25 review,
    -- pass 3: security + encaixe P1)
    if not exists (select 1 from public.battle_entries e where e.battle_id = v and e.session_id = p_session) then
      select s.opened_by into v_account from public.sessions s where s.id = p_session;
      if (select count(*) from public.battle_entries e join public.sessions s on s.id = e.session_id
          where e.battle_id = v and s.opened_by = v_account) >= 3 then
        return null;
      end if;
      if not exists (select 1 from public.battle_entries e join public.sessions s on s.id = e.session_id
                     where e.battle_id = v and s.opened_by = v_account)
         and (select count(distinct s.opened_by) from public.battle_entries e join public.sessions s on s.id = e.session_id
              where e.battle_id = v) >= p_max_sessions then
        return null;
      end if;
    end if;
    select exists (select 1 from public.battle_sessions bs where bs.battle_id = v and bs.session_id <> p_session)
    into v_others;
    -- its span from this fight when nobody else is in it, or when the same people are (15 min at most from
    -- the anchor each way, so joiners never walk it further); the server it did not know
    update public.battles
    set start_at = case when not v_others then least(start_at, p_start)
                        when v_people >= 5 then greatest(least(start_at, p_start), coalesce(anchor_start, start_at) - interval '15 minutes')
                        else start_at end,
        end_at = case when not v_others then greatest(end_at, p_end)
                      when v_people >= 5 then least(greatest(end_at, p_end), coalesce(anchor_end, end_at) + interval '15 minutes')
                      else end_at end,
        anchor_start = case when not v_others then least(coalesce(anchor_start, start_at), p_start) else anchor_start end,
        anchor_end = case when not v_others then greatest(coalesce(anchor_end, end_at), p_end) else anchor_end end,
        server = coalesce(server, p_server)
    where id = v;
  end if;
  -- the battle this fight's line was in until now: it loses the line when the fight moved
  select bs.battle_id into v_old from public.battle_sessions bs where bs.session_id = p_session and bs.battle_index = p_index;
  -- the line replaced in place (the worker no longer clears a session's links first: while they were gone another
  -- link_fight did not see the session and made a second battle, and unlistOrphans took its battles off the list);
  -- seen_at nulled as the delete and insert did: the battle reads this analysis again
  insert into public.battle_sessions (battle_id, session_id, battle_index, fight)
  values (v, p_session, p_index, p_fight)
  on conflict (session_id, battle_index) do update set battle_id = excluded.battle_id, fight = excluded.fight, seen_at = null;
  -- the first time this session enters this battle: claim_battle_rebuild builds it after the quiet window alone
  insert into public.battle_entries (battle_id, session_id) values (v, p_session) on conflict do nothing;
  if found then
    update public.battles set entered_at = now() where id = v;
  end if;
  -- the map: the one the recordings of the most distinct accounts name (a tie at the top: unknown); no
  -- recording names one: the battle's, else this fight's
  select max(n) filter (where rk = 1), max(n) filter (where rk = 2), max(c) filter (where rk = 1)
  into v_top, v_second, v_map
  from (
    select c, n, row_number() over (order by n desc, c) rk
    from (
      select r.cluster c, count(distinct r.user_id) n
      from public.battle_sessions bs
      join public.recordings r on r.session_id = bs.session_id
      join public.battles b on b.id = bs.battle_id
      where bs.battle_id = v and r.cluster is not null
        and r.start_at <= b.end_at + interval '5 minutes' and r.end_at >= b.start_at - interval '5 minutes'
      group by r.cluster
    ) t
  ) ranked;
  update public.battles
  set cluster = case when v_top is null then coalesce(cluster, p_cluster)
                     when v_second is not null and v_second = v_top then null
                     else v_map end
  where id = v and created_at >= now() - interval '24 hours';
  -- the span of the fighting of its only session; the battle the line left too (its one session left gives it)
  perform public.battle_single_span(v);
  if v_old is not null and v_old <> v then
    perform public.battle_single_span(v_old);
  end if;
  return v;
end $$;
revoke all on function public.link_fight(uuid, int, text, text, timestamptz, timestamptz, jsonb, uuid[], interval, int) from public, anon, authenticated;
grant execute on function public.link_fight(uuid, int, text, text, timestamptz, timestamptz, jsonb, uuid[], interval, int) to service_role;

notify pgrst, 'reload schema';
