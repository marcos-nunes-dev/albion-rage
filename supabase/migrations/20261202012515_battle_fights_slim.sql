-- What the worker needs of each session's fight in a battle, cut down inside the database. A session's
-- report is megabytes (long sessions, 255-player fights); reading the whole reports of a battle's
-- sessions through the API hit the 8 s statement timeout (2026-12-02) and the battle left the list.
create or replace function public.battle_fights(p_battle uuid)
returns table (session_id uuid, protected boolean, fight jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, s.protected,
    case when f.b is null or jsonb_typeof(f.b) <> 'object' then null else jsonb_build_object(
      'durationSeconds', f.b->'durationSeconds',
      'phases', (select coalesce(sum(jsonb_array_length(coalesce(e->'phases', '[]'::jsonb))), 0)
                 from jsonb_array_elements(coalesce(f.b->'engagements', '[]'::jsonb)) e),
      'players', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', p->'name', 'guild', p->'guild', 'alliance', p->'alliance', 'friendly', p->'friendly',
                    'kills', p->'metrics'->'kills', 'deaths', p->'metrics'->'deaths')), '[]'::jsonb)
                  from jsonb_array_elements(coalesce(f.b->'players', '[]'::jsonb)) p),
      'deaths', (select coalesce(jsonb_agg(jsonb_build_object(
                   'victim', x->'victim', 'victimGuild', x->'victimGuild', 'by', x->'by', 'at', x->'at')), '[]'::jsonb)
                 from jsonb_array_elements(coalesce(f.b->'falls', '[]'::jsonb)) x where x->>'type' = 'death')
    ) end
  from public.battle_sessions bs
  join public.sessions s on s.id = bs.session_id
  left join public.reports r on r.session_id = s.id
  cross join lateral (select r.report->'battles'->bs.battle_index as b) f
  where bs.battle_id = p_battle and s.deleted_at is null
$$;
revoke all on function public.battle_fights(uuid) from public, anon, authenticated;
grant execute on function public.battle_fights(uuid) to service_role;

-- The worker (service_role) builds reports of big fights: it gets more time than the site's roles,
-- which keep their short limits.
alter role service_role set statement_timeout = '60s';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
