-- Each player's weapon in a battle (lowercase name -> item id), for the list: searching a player shows
-- the weapon they fought with instead of the map. Written by the worker with the battle's line.
alter table public.battles add column if not exists weapons jsonb;

-- the fight line carries each player's weapon too (a link saved before falls back to this cut)
create or replace function public.battle_fight_line(b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when b is null or jsonb_typeof(b) <> 'object' then null else jsonb_build_object(
    'durationSeconds', b->'durationSeconds',
    'phases', (select coalesce(sum(jsonb_array_length(coalesce(e->'phases', '[]'::jsonb))), 0)
               from jsonb_array_elements(coalesce(b->'engagements', '[]'::jsonb)) e),
    'players', (select coalesce(jsonb_agg(jsonb_build_object(
                  'name', p->'name', 'guild', p->'guild', 'alliance', p->'alliance', 'friendly', p->'friendly',
                  'kills', p->'metrics'->'kills', 'deaths', p->'metrics'->'deaths', 'weapon', p->'weaponId')), '[]'::jsonb)
                from jsonb_array_elements(coalesce(b->'players', '[]'::jsonb)) p),
    'deaths', (select coalesce(jsonb_agg(jsonb_build_object(
                 'victim', x->'victim', 'victimGuild', x->'victimGuild', 'by', x->'by', 'at', x->'at')), '[]'::jsonb)
               from jsonb_array_elements(coalesce(b->'falls', '[]'::jsonb)) x where x->>'type' = 'death')
  ) end
$$;
revoke all on function public.battle_fight_line(jsonb) from public, anon, authenticated;
grant execute on function public.battle_fight_line(jsonb) to service_role;

notify pgrst, 'reload schema';
