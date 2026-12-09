-- battle_sessions.fight holds a session's own fight line (players, guilds, kills, deaths, weapons). The
-- table is readable by anyone, protected (password) sessions included, so their line was public while
-- their report needs the password. Only the worker (service_role) reads the line; the site reads the
-- link columns.
revoke select on public.battle_sessions from anon, authenticated;
grant select (battle_id, session_id, battle_index) on public.battle_sessions to anon, authenticated;
