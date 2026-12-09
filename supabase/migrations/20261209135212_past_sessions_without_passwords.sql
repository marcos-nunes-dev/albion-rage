-- Passwords belong to the old live sessions only: the app opens past sessions without them (both null),
-- and no protected session exists. A direct call could still make one, whose site unlock any stranger can
-- keep locked (the wrong-password lock counts per session) and whose fight line went public through
-- battle_sessions. open_past_session keeps its signature and ignores both passwords.
create or replace function public.open_past_session(p_character text, p_guild text, p_comp text, p_comp_config jsonb, p_drop_slot text, p_drop_key text, p_from timestamp with time zone, p_to timestamp with time zone, p_session_password text default null, p_caller_password text default null)
returns table(session_id uuid, code text)
language plpgsql security definer set search_path = '' as $$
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
  insert into public.sessions (id, comp, comp_config, opened_by, opener_character, scope_name, caller, caller_user_id, callers, caller_seen_at, protected, opened_at, closed_at, past)
  values (v_id, p_comp, p_comp_config, auth.uid(), p_character, nullif(p_guild, ''), p_character, auth.uid(),
          jsonb_build_array(jsonb_build_object('name', p_character, 'dropSlot', p_drop_slot, 'dropKey', p_drop_key)), now(),
          false, p_from, p_to, true);
  insert into public.session_codes values (v_id, v_code);
  insert into public.session_secrets (session_id, join_hash, caller_hash) values (v_id, null, null);
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), p_character);
  return query select v_id, v_code;
end $$;
