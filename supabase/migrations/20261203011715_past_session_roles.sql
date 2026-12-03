-- A session opened after the fight (open_past_session) is born closed, and update_session_roles only let
-- the caller of an OPEN session change roles: marking who called a past fight failed. Past sessions are
-- now flagged, and their caller may set the roles (the app does it right after opening one).
alter table public.sessions add column if not exists past boolean not null default false;

create or replace function public.open_past_session(p_character text, p_guild text, p_comp text, p_comp_config jsonb, p_drop_slot text, p_drop_key text, p_from timestamptz, p_to timestamptz, p_session_password text default null, p_caller_password text default null)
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
  insert into public.sessions (id, comp, comp_config, opened_by, opener_character, scope_name, caller, caller_user_id, callers, caller_seen_at, protected, opened_at, closed_at, past)
  values (v_id, p_comp, p_comp_config, auth.uid(), p_character, nullif(p_guild, ''), p_character, auth.uid(),
          jsonb_build_array(jsonb_build_object('name', p_character, 'dropSlot', p_drop_slot, 'dropKey', p_drop_key)), now(),
          public.hash_password(p_session_password) is not null, p_from, p_to, true);
  insert into public.session_codes values (v_id, v_code);
  insert into public.session_secrets (session_id, join_hash, caller_hash)
  values (v_id, public.hash_password(p_session_password), public.hash_password(p_caller_password));
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), p_character);
  return query select v_id, v_code;
end $function$;

create or replace function public.update_session_roles(p_session uuid, p_caller text, p_callers jsonb, p_defense_callers jsonb, p_comp text, p_comp_config jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_user uuid;
begin
  if not (
    public.is_session_caller(p_session)
    or (exists (select 1 from public.sessions x where x.id = p_session and x.past and x.caller_user_id = auth.uid())
        and public.is_session_member(p_session))
  ) then raise exception 'só o caller muda os papéis' using errcode = '42501'; end if;
  if p_caller is not null then
    select m.user_id into v_user from public.session_members m
    where m.session_id = p_session and not m.removed and m.character = p_caller limit 1;
    if v_user is null then raise exception 'esse jogador não está na sessão' using errcode = 'P0001', hint = 'not_member'; end if;
  end if;
  update public.sessions set
    caller = coalesce(p_caller, caller),
    caller_user_id = coalesce(v_user, caller_user_id),
    callers = coalesce(p_callers, callers),
    defense_callers = coalesce(p_defense_callers, defense_callers),
    comp = coalesce(p_comp, comp),
    comp_config = coalesce(p_comp_config, comp_config),
    roles_at = case when p_callers is not null or p_defense_callers is not null or p_comp is not null or p_comp_config is not null then now() else roles_at end,
    caller_seen_at = now()
  where id = p_session;
end $function$;
