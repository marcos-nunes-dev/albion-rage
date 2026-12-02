-- Each session's fight, cut down, stored with its link when the worker analyzes the session (it has the
-- report in memory then): reading a battle costs a few kB per session however long the sessions are.
-- battle_fights used to detoast each session's whole report (MB) to take one fight: 12 s on a cold cache.
alter table public.battle_sessions add column if not exists fight jsonb;

create or replace function public.battle_fight_line(b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when b is null or jsonb_typeof(b) <> 'object' then null else jsonb_build_object(
    'durationSeconds', b->'durationSeconds',
    'phases', (select coalesce(sum(jsonb_array_length(coalesce(e->'phases', '[]'::jsonb))), 0)
               from jsonb_array_elements(coalesce(b->'engagements', '[]'::jsonb)) e),
    'players', (select coalesce(jsonb_agg(jsonb_build_object(
                  'name', p->'name', 'guild', p->'guild', 'alliance', p->'alliance', 'friendly', p->'friendly',
                  'kills', p->'metrics'->'kills', 'deaths', p->'metrics'->'deaths')), '[]'::jsonb)
                from jsonb_array_elements(coalesce(b->'players', '[]'::jsonb)) p),
    'deaths', (select coalesce(jsonb_agg(jsonb_build_object(
                 'victim', x->'victim', 'victimGuild', x->'victimGuild', 'by', x->'by', 'at', x->'at')), '[]'::jsonb)
               from jsonb_array_elements(coalesce(b->'falls', '[]'::jsonb)) x where x->>'type' = 'death')
  ) end
$$;
revoke all on function public.battle_fight_line(jsonb) from public, anon, authenticated;
grant execute on function public.battle_fight_line(jsonb) to service_role;

-- the stored line; a link saved before it existed falls back to cutting the session's report
create or replace function public.battle_fights(p_battle uuid)
returns table (session_id uuid, protected boolean, fight jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, s.protected,
    coalesce(bs.fight, (select public.battle_fight_line(r.report->'battles'->bs.battle_index)
                        from public.reports r where r.session_id = s.id))
  from public.battle_sessions bs
  join public.sessions s on s.id = bs.session_id
  where bs.battle_id = p_battle and s.deleted_at is null
$$;
revoke all on function public.battle_fights(uuid) from public, anon, authenticated;
grant execute on function public.battle_fights(uuid) to service_role;

update public.battle_sessions bs
set fight = public.battle_fight_line((select r.report->'battles'->bs.battle_index from public.reports r where r.session_id = bs.session_id))
where bs.fight is null;

notify pgrst, 'reload schema';
