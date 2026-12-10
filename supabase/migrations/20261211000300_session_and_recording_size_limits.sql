-- What a client writes into the database has a size, like the files it uploads, whatever function writes it
-- (the past-session RPCs of the app, and the live-session ones kept for older apps):
--  * sessions: at most 60 opened per account in 24 h (a long night of ZvZ is a few dozen sent fights);
--    names (character, caller, comp, guild) up to 64 characters; callers lists and comp config under 16 KB
--    (the automatic comp the app sends is ~12 KB).
--  * session_members: character up to 64 characters.
--  * recordings: meta under 4 KB, character/guild up to 64 characters, server/cluster up to 128 (real rows:
--    meta ~120 bytes, character 16, server ~40, cluster ~45).
-- The constraints are NOT VALID: new and changed rows are checked now; the existing ones are validated by
-- 20261211000900_validate_recording_limits.sql once no row breaks them.
-- open_past_session no longer keeps the comp config the app sends: every session made since comps left the
-- app (2026-12-04) is read with the automatic comp, whatever config it carries (apps/worker/src/comps.ts).

-- when a session row was made (opened_at is the fight's window, chosen by the client); older rows: unknown
alter table public.sessions add column if not exists created_at timestamptz;
alter table public.sessions alter column created_at set default now();
create index if not exists sessions_opened_by_created on public.sessions (opened_by, created_at) where created_at is not null;

create or replace function public.sessions_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := now();
  if (select count(*) from public.sessions s where s.opened_by = new.opened_by and s.created_at > now() - interval '24 hours') >= 60 then
    raise exception 'limite de lutas enviadas hoje atingido: tente de novo mais tarde' using errcode = 'P0001', hint = 'quota';
  end if;
  return new;
end $$;
revoke all on function public.sessions_quota() from public, anon, authenticated;
drop trigger if exists sessions_quota on public.sessions;
create trigger sessions_quota before insert on public.sessions for each row execute function public.sessions_quota();

create or replace function public.open_past_session(p_character text, p_guild text, p_comp text, p_comp_config jsonb, p_drop_slot text, p_drop_key text, p_from timestamp with time zone, p_to timestamp with time zone, p_session_password text default null, p_caller_password text default null)
returns table(session_id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_code text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if coalesce(trim(p_character), '') = '' or length(p_character) > 64 or length(p_guild) > 64 or length(p_comp) > 64
     or length(p_drop_slot) > 64 or length(p_drop_key) > 64 then
    raise exception 'dados da luta inválidos' using errcode = 'P0001', hint = 'too_big';
  end if;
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
  v_code := public.new_session_code();
  insert into public.sessions (id, comp, comp_config, opened_by, opener_character, scope_name, caller, caller_user_id, callers, caller_seen_at, protected, opened_at, closed_at, past)
  values (v_id, p_comp, null, auth.uid(), p_character, nullif(p_guild, ''), p_character, auth.uid(),
          jsonb_build_array(jsonb_build_object('name', p_character, 'dropSlot', p_drop_slot, 'dropKey', p_drop_key)), now(),
          false, p_from, p_to, true);
  insert into public.session_codes values (v_id, v_code);
  insert into public.session_secrets (session_id, join_hash, caller_hash) values (v_id, null, null);
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), p_character);
  return query select v_id, v_code;
end $$;

create or replace function public.update_session_roles(p_session uuid, p_caller text, p_callers jsonb, p_defense_callers jsonb, p_comp text, p_comp_config jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_user uuid;
begin
  if length(p_caller) > 64 or length(p_comp) > 64
     or pg_column_size(p_callers) >= 16384 or pg_column_size(p_defense_callers) >= 16384 or pg_column_size(p_comp_config) >= 16384 then
    raise exception 'papéis grandes demais' using errcode = 'P0001', hint = 'too_big';
  end if;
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

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sessions_sizes' and conrelid = 'public.sessions'::regclass) then
    alter table public.sessions add constraint sessions_sizes check (
      coalesce(pg_column_size(comp_config), 0) < 16384
      and coalesce(pg_column_size(callers), 0) < 16384
      and coalesce(pg_column_size(defense_callers), 0) < 16384
      and coalesce(length(opener_character), 0) <= 64
      and coalesce(length(caller), 0) <= 64
      and coalesce(length(comp), 0) <= 64
      and coalesce(length(scope_name), 0) <= 64
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'session_members_sizes' and conrelid = 'public.session_members'::regclass) then
    alter table public.session_members add constraint session_members_sizes check (coalesce(length(character), 0) <= 64) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'recordings_sizes' and conrelid = 'public.recordings'::regclass) then
    alter table public.recordings add constraint recordings_sizes check (
      pg_column_size(meta) < 4096
      and length(character) <= 64
      and coalesce(length(guild_slug), 0) <= 64
      and coalesce(length(server), 0) <= 128
      and coalesce(length(cluster), 0) <= 128
    ) not valid;
  end if;
end $$;

notify pgrst, 'reload schema';
