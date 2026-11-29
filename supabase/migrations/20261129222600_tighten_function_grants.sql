-- Security advisor follow-up. Functions only the signed-in app calls are not callable anonymously; the
-- first design's guild functions and the auth trigger are not callable at all; fixed search_path on the
-- two helpers that lacked it. The membership helpers stay callable: RLS policies run them as the caller.

revoke execute on function public.caller_heartbeat(uuid) from anon, public;
revoke execute on function public.claim_caller(uuid) from anon, public;
revoke execute on function public.close_session(uuid) from anon, public;
revoke execute on function public.open_session(text, text, text, jsonb, text, text, text, text) from anon, public;
revoke execute on function public.join_session(text, text, text) from anon, public;
revoke execute on function public.remove_session_member(uuid, uuid) from anon, public;
revoke execute on function public.session_code(uuid, boolean) from anon, public;
revoke execute on function public.set_my_signal(uuid, text, text, text) from anon, public;
revoke execute on function public.update_session_roles(uuid, text, jsonb, jsonb, text, jsonb) from anon, public;
grant execute on function public.caller_heartbeat(uuid), public.claim_caller(uuid), public.close_session(uuid),
  public.open_session(text, text, text, jsonb, text, text, text, text), public.join_session(text, text, text),
  public.remove_session_member(uuid, uuid), public.session_code(uuid, boolean), public.set_my_signal(uuid, text, text, text),
  public.update_session_roles(uuid, text, jsonb, jsonb, text, jsonb) to authenticated;

revoke execute on function public.claim_character(text, text, text) from anon, authenticated, public;
revoke execute on function public.save_corrections(uuid, jsonb) from anon, authenticated, public;
revoke execute on function public.handle_new_user() from anon, authenticated, public;

alter function public.slug(text) set search_path = '';
create or replace function public.slug(name text) returns text
language sql immutable set search_path = '' as $$
  select trim(both '-' from regexp_replace(lower(extensions.unaccent(coalesce(name, ''))), '[^a-z0-9]+', '-', 'g'))
$$;
alter function public.in_scope(text, text) set search_path = '';
create or replace function public.in_scope(kind text, scope_slug text) returns boolean
language sql stable set search_path = '' as $$
  select case kind when 'guild' then public.is_guild_member(scope_slug)
                   when 'alliance' then public.is_alliance_member(scope_slug)
                   else false end
$$;
