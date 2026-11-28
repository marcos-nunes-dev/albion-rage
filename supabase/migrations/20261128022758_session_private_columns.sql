-- A protected session's comp and signals were readable by anyone through the public API (RLS filters
-- rows, not columns). The public keeps the session's listing columns; the comp configuration and the
-- callers' signals (slots, keys) are read by the session's members through session_info().

revoke select on public.sessions from anon, authenticated;
grant select (id, comp, caller, opener_character, opened_at, closed_at, protected, deleted_at) on public.sessions to anon, authenticated;

/** The full session for its members (the app). */
create or replace function public.session_info(p_session uuid)
returns table (
  id uuid,
  comp text,
  comp_config jsonb,
  caller text,
  callers jsonb,
  defense_callers jsonb,
  opener_character text,
  opened_at timestamptz,
  closed_at timestamptz,
  caller_seen_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.comp, s.comp_config, s.caller, s.callers, s.defense_callers, s.opener_character, s.opened_at, s.closed_at, s.caller_seen_at
  from public.sessions s
  where s.id = p_session and s.deleted_at is null and public.is_session_member(p_session)
$$;
revoke all on function public.session_info(uuid) from public, anon;
grant execute on function public.session_info(uuid) to authenticated;
