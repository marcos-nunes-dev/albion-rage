-- Who recorded a fight is never published, yet the public key could read every session's opener
-- character, caller, scope (guild) names and times. The site reads a session through session_public now
-- (20261210174321). The row policies of reports, battles and battle_sessions check sessions.id,
-- deleted_at and protected as the reader (anon/authenticated), so those three columns stay readable;
-- nothing else does. The app (0.9.0 and later) never reads sessions directly (its RPCs are security
-- definer) and the worker uses the service role.
revoke select on public.sessions from anon, authenticated;
grant select (id, protected, deleted_at) on public.sessions to anon, authenticated;
