-- A session re-analyzed after its battles froze (a late upload of another fight) keeps the links it
-- already had: it is re-linked to the same frozen battle, which does not change. A fight new to a frozen
-- battle, or a fight that ended over 24 h ago and was never linked, is still ignored (null).
create or replace function public.link_fight(
  p_session uuid, p_index int, p_server text, p_cluster text, p_start timestamptz, p_end timestamptz,
  p_fight jsonb, p_prefer uuid[], p_gap interval default '2 minutes'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_end timestamptz; v_mine boolean;
begin
  -- without a known map a fight is never merged (unknown = not the same)
  if p_cluster is not null then
    perform pg_advisory_xact_lock(hashtext('battle-place:' || p_cluster));
    select b.id, b.end_at, b.id = any(coalesce(p_prefer, '{}')) into v, v_end, v_mine
    from public.battles b
    where b.cluster = p_cluster
      and b.start_at <= p_end + p_gap and b.end_at >= p_start - p_gap
      and (p_server is null or b.server is null or b.server = p_server)
    order by (b.id = any(coalesce(p_prefer, '{}'))) desc,
             (least(p_end, b.end_at) - greatest(p_start, b.start_at)) desc
    limit 1;
  end if;
  if v is not null and v_end < now() - interval '24 hours' then
    -- frozen: only a link it already had comes back, the battle stays as it is
    if not v_mine then
      return null;
    end if;
  elsif p_end < now() - interval '24 hours' then
    return null;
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
