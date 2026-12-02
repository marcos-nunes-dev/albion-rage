-- A session opened after the fact: the player forgot to open one, the app recorded anyway (it always
-- does), and they pick the fight from their recordings. Same rows as open_session, with the window in
-- the past and already closed; uploads then go through the usual member policies. Guard rails: a window
-- of at most 6 hours, starting at most 7 days ago, not ending in the future.
create or replace function public.open_past_session(
  p_character text,
  p_guild text,
  p_comp text,
  p_comp_config jsonb,
  p_drop_slot text,
  p_drop_key text,
  p_from timestamptz,
  p_to timestamptz,
  p_session_password text default null,
  p_caller_password text default null
)
returns table(session_id uuid, code text)
language plpgsql
security definer
set search_path to ''
as $function$
declare v_id uuid := gen_random_uuid(); v_code text := public.new_session_code();
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_from is null or p_to is null or p_to <= p_from then
    raise exception 'janela da luta inválida' using errcode = 'P0001', hint = 'bad_window';
  end if;
  if p_to - p_from > interval '6 hours' then
    raise exception 'a janela passa de 6 horas: escolha só a luta' using errcode = 'P0001', hint = 'bad_window';
  end if;
  if p_from < now() - interval '7 days' then
    raise exception 'gravação antiga demais (mais de 7 dias)' using errcode = 'P0001', hint = 'too_old';
  end if;
  if p_to > now() + interval '5 minutes' then
    raise exception 'a janela termina no futuro' using errcode = 'P0001', hint = 'bad_window';
  end if;
  insert into public.sessions (id, comp, comp_config, opened_by, opener_character, scope_name, caller, caller_user_id, callers, caller_seen_at, protected, opened_at, closed_at)
  values (v_id, p_comp, p_comp_config, auth.uid(), p_character, nullif(p_guild, ''), p_character, auth.uid(),
          jsonb_build_array(jsonb_build_object('name', p_character, 'dropSlot', p_drop_slot, 'dropKey', p_drop_key)), now(),
          public.hash_password(p_session_password) is not null, p_from, p_to);
  insert into public.session_codes values (v_id, v_code);
  insert into public.session_secrets (session_id, join_hash, caller_hash)
  values (v_id, public.hash_password(p_session_password), public.hash_password(p_caller_password));
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), p_character);
  return query select v_id, v_code;
end $function$;

revoke execute on function public.open_past_session(text, text, text, jsonb, text, text, timestamptz, timestamptz, text, text) from anon, public;
grant execute on function public.open_past_session(text, text, text, jsonb, text, text, timestamptz, timestamptz, text, text) to authenticated, service_role;
