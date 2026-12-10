-- A session's fight line has one implementation: fightLine in the worker (apps/worker/src/battles.ts),
-- stored with each link since 2026-12-02. The SQL copy (battle_fight_line) only cut lines for links older
-- than that, from report columns that are empty since 2026-12-02 and recordings long purged: it returns
-- null now (kept for its signature), and battle_fights reads the stored line alone.
create or replace function public.battle_fight_line(b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select null::jsonb
$$;
revoke all on function public.battle_fight_line(jsonb) from public, anon, authenticated;
grant execute on function public.battle_fight_line(jsonb) to service_role;

create or replace function public.battle_fights(p_battle uuid)
returns table (session_id uuid, protected boolean, fight jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, s.protected, bs.fight
  from public.battle_sessions bs
  join public.sessions s on s.id = bs.session_id
  where bs.battle_id = p_battle and s.deleted_at is null
$$;
revoke all on function public.battle_fights(uuid) from public, anon, authenticated;
grant execute on function public.battle_fights(uuid) to service_role;

notify pgrst, 'reload schema';
