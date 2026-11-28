-- Hardening after the end-to-end review:
--  1. The caller is an ACCOUNT, not a character name: a member could join under the caller's
--     character name and become the caller. Sessions keep caller_user_id; a character can be in a
--     session only once.
--  2. Password guessing: after 8 wrong passwords a session locks for 10 minutes. Passwords are trimmed
--     and capped at 72 characters (bcrypt ignores the rest). Helper functions are not callable by clients.
--  3. recordings.uploaded_at is set by the server: a far-future value kept a session re-analyzed forever.
--  4. The caller can delete a session after closing it.

-- --- 1. caller account --------------------------------------------------------------------------------

alter table public.sessions add column if not exists caller_user_id uuid references auth.users;
update public.sessions s set caller_user_id = coalesce(
  (select m.user_id from public.session_members m where m.session_id = s.id and not m.removed and m.character = s.caller limit 1),
  s.opened_by)
where s.caller_user_id is null;

create or replace function public.is_session_caller(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sessions x where x.id = s and x.closed_at is null and x.caller_user_id = auth.uid())
    and public.is_session_member(s)
$$;

/** Same, also for a closed session (delete after closing). */
create or replace function public.was_session_caller(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sessions x where x.id = s and x.caller_user_id = auth.uid())
$$;

create or replace function public.open_session(
  p_character text, p_guild text, p_comp text, p_comp_config jsonb, p_drop_slot text, p_drop_key text,
  p_session_password text default null, p_caller_password text default null
) returns table (session_id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_code text := public.new_session_code();
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  insert into public.sessions (id, comp, comp_config, opened_by, opener_character, scope_name, caller, caller_user_id, callers, caller_seen_at, protected)
  values (v_id, p_comp, p_comp_config, auth.uid(), p_character, nullif(p_guild, ''), p_character, auth.uid(),
          jsonb_build_array(jsonb_build_object('name', p_character, 'dropSlot', p_drop_slot, 'dropKey', p_drop_key)), now(),
          public.hash_password(p_session_password) is not null);
  insert into public.session_codes values (v_id, v_code);
  insert into public.session_secrets (session_id, join_hash, caller_hash)
  values (v_id, public.hash_password(p_session_password), public.hash_password(p_caller_password));
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), p_character);
  return query select v_id, v_code;
end $$;

/** Handing over: the new caller must be a member playing that character. */
create or replace function public.update_session_roles(
  p_session uuid, p_caller text, p_callers jsonb, p_defense_callers jsonb, p_comp text, p_comp_config jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not public.is_session_caller(p_session) then raise exception 'só o caller muda os papéis' using errcode = '42501'; end if;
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
    caller_seen_at = now()
  where id = p_session;
end $$;

create or replace function public.claim_caller(p_session uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_char text; v_ok boolean;
begin
  select m.character into v_char from public.session_members m where m.session_id = p_session and m.user_id = auth.uid() and not m.removed;
  update public.sessions s set caller = v_char, caller_user_id = auth.uid(), caller_seen_at = now()
  where s.id = p_session and s.closed_at is null and v_char is not null
    and s.callers @> jsonb_build_array(jsonb_build_object('name', v_char))
    and coalesce(s.caller_seen_at, '-infinity') < now() - interval '60 seconds'
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;

-- --- 2. passwords ----------------------------------------------------------------------------------------

alter table public.session_secrets
  add column if not exists failures integer not null default 0,
  add column if not exists locked_until timestamptz;

create or replace function public.hash_password(p_password text) returns text
language plpgsql volatile set search_path = '' as $$
declare v text := trim(coalesce(p_password, ''));
begin
  if v = '' then return null; end if;
  if length(v) > 72 then raise exception 'senha longa demais (máx. 72)' using errcode = 'P0001', hint = 'password_length'; end if;
  return extensions.crypt(v, extensions.gen_salt('bf', 10));
end $$;

create or replace function public.password_ok(p_hash text, p_password text) returns boolean
language sql immutable set search_path = '' as $$
  select p_hash is not null and trim(coalesce(p_password, '')) <> '' and extensions.crypt(trim(p_password), p_hash) = p_hash
$$;

/** Counts a password attempt on a session; raises while the session is locked. Returns the attempt's result. */
create or replace function public.password_attempt(p_session uuid, p_ok boolean) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_locked timestamptz;
begin
  select locked_until into v_locked from public.session_secrets where session_id = p_session for update;
  if v_locked is not null and v_locked > now() then
    raise exception 'muitas tentativas: espere alguns minutos' using errcode = 'P0001', hint = 'locked';
  end if;
  if p_ok then
    update public.session_secrets set failures = 0, locked_until = null where session_id = p_session;
  else
    update public.session_secrets set
      failures = case when failures + 1 >= 8 then 0 else failures + 1 end,
      locked_until = case when failures + 1 >= 8 then now() + interval '10 minutes' else locked_until end
    where session_id = p_session;
  end if;
  return p_ok;
end $$;

create or replace function public.join_session(p_code text, p_character text, p_password text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_closed timestamptz; v_deleted timestamptz; v_removed boolean; v_hash text; v_member boolean; v_char text := nullif(trim(coalesce(p_character, '')), '');
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select c.session_id, s.closed_at, s.deleted_at, x.join_hash into v_id, v_closed, v_deleted, v_hash
  from public.session_codes c
  join public.sessions s on s.id = c.session_id
  left join public.session_secrets x on x.session_id = s.id
  where c.code = upper(trim(p_code));
  if v_id is null or v_deleted is not null then raise exception 'código inválido' using errcode = 'P0001', hint = 'bad_code'; end if;
  if v_closed is not null then raise exception 'sessão encerrada' using errcode = 'P0001', hint = 'closed'; end if;
  select m.removed, true into v_removed, v_member from public.session_members m where m.session_id = v_id and m.user_id = auth.uid();
  if v_removed then raise exception 'removido da sessão pelo caller' using errcode = 'P0001', hint = 'removed'; end if;
  -- the password is asked once: members who already joined come back without it
  if v_hash is not null and not coalesce(v_member, false) then
    if not public.password_attempt(v_id, public.password_ok(v_hash, p_password)) then
      raise exception 'senha da sessão incorreta' using errcode = 'P0001', hint = 'password';
    end if;
  end if;
  -- a character is in a session once: nobody joins under someone else's name (the caller's, for one)
  if v_char is not null and exists (
    select 1 from public.session_members m where m.session_id = v_id and m.user_id <> auth.uid() and not m.removed and lower(m.character) = lower(v_char)
  ) then
    raise exception 'esse personagem já está na sessão com outra conta' using errcode = 'P0001', hint = 'character_taken';
  end if;
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), v_char)
  on conflict (session_id, user_id) do update set character = coalesce(excluded.character, public.session_members.character);
  return v_id;
end $$;

create or replace function public.unlock_report(p_session uuid, p_password text) returns table (report jsonb, can_delete boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare x public.session_secrets; v_deleted timestamptz; v_caller boolean; v_join boolean;
begin
  select s.deleted_at into v_deleted from public.sessions s where s.id = p_session;
  if not found or v_deleted is not null then return; end if;
  select * into x from public.session_secrets where session_id = p_session;
  v_caller := public.password_ok(x.caller_hash, p_password);
  v_join := public.password_ok(x.join_hash, p_password);
  if not public.password_attempt(p_session, v_caller or v_join) then
    raise exception 'senha incorreta' using errcode = 'P0001', hint = 'password';
  end if;
  return query select r.report, v_caller from public.reports r where r.session_id = p_session;
end $$;

create or replace function public.delete_session(p_session uuid, p_caller_password text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.session_secrets; v_ok boolean;
begin
  if public.was_session_caller(p_session) then
    v_ok := true;
  else
    select * into x from public.session_secrets where session_id = p_session;
    v_ok := public.password_attempt(p_session, public.password_ok(x.caller_hash, p_caller_password));
  end if;
  if not v_ok then raise exception 'senha do caller incorreta' using errcode = 'P0001', hint = 'password'; end if;
  update public.sessions set deleted_at = now(), closed_at = coalesce(closed_at, now()) where id = p_session;
end $$;

-- helpers run inside the functions above (as their owner), never called by clients
revoke all on function public.hash_password(text) from public, anon, authenticated;
revoke all on function public.password_ok(text, text) from public, anon, authenticated;
revoke all on function public.password_attempt(uuid, boolean) from public, anon, authenticated;
revoke all on function public.new_session_code() from public, anon, authenticated;
revoke all on function public.was_session_caller(uuid) from public, anon;

-- --- 3. upload time is the server's ---------------------------------------------------------------------

create or replace function public.recordings_uploaded_now() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.uploaded_at := now();
  return new;
end $$;

drop trigger if exists recordings_uploaded_now on public.recordings;
create trigger recordings_uploaded_now before insert or update on public.recordings
  for each row execute function public.recordings_uploaded_now();
