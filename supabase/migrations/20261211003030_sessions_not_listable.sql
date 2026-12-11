-- A session is read by its id only, never listed. Step 2 of 2, applied once the site that reads through
-- session_public, session_report_row, session_report_json and session_battles
-- (20261211001758_session_reads_by_id.sql) is deployed: the public (anon key, and signed-in apps) no longer
-- reads sessions, reports or battle_sessions directly, so no list of session ids comes out of them. The row
-- policies of those tables and of battles check visibility through security definer functions, so they need
-- none of these reads. The app (0.9.0 and later) reads none of these tables; the worker uses the service role.
revoke select on public.sessions from anon, authenticated;
revoke select (id, protected, deleted_at) on public.sessions from anon, authenticated;
revoke select on public.reports from anon, authenticated;
revoke select on public.battle_sessions from anon, authenticated;
revoke select (battle_id, session_id, battle_index) on public.battle_sessions from anon, authenticated;
