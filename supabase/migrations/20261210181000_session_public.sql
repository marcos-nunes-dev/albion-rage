-- Who recorded a fight is never published, yet the public key could read every session's opener
-- character, caller, scope (guild) names and times, and battles.sides lists each battle's session ids.
-- The site reads a session through session_public now, which returns only what its page shows.
--
-- The row policies of reports, battles and battle_sessions check sessions.id, deleted_at and protected
-- as the reader (anon/authenticated), so those three columns stay readable; nothing else does. The app
-- (0.9.0 and later) never reads sessions directly (its RPCs are security definer) and the worker uses
-- the service role.

revoke select on public.sessions from anon, authenticated;
grant select (id, protected, deleted_at) on public.sessions to anon, authenticated;

create or replace function public.session_public(p_id uuid)
returns table (opened_at timestamptz, protected boolean)
language sql stable security definer set search_path = '' as $$
  select s.opened_at, s.protected from public.sessions s where s.id = p_id and s.deleted_at is null
$$;

revoke all on function public.session_public(uuid) from public;
grant execute on function public.session_public(uuid) to anon, authenticated;
