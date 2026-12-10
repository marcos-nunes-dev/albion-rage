-- The site reads a session through session_public, which returns only what its page shows (who recorded a
-- fight is never published). The table's columns become private in a later migration, applied with the
-- site that uses this function (sessions_columns_private).
create or replace function public.session_public(p_id uuid)
returns table (opened_at timestamptz, protected boolean)
language sql stable security definer set search_path = '' as $$
  select s.opened_at, s.protected from public.sessions s where s.id = p_id and s.deleted_at is null
$$;

revoke all on function public.session_public(uuid) from public;
grant execute on function public.session_public(uuid) to anon, authenticated;
