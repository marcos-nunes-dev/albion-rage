-- A wrong password must be COUNTED: raising an error rolled the failure counter back, so the lock never
-- triggered. The functions now return "wrong password" instead of raising (only "locked" raises).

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
  if v_hash is not null and not coalesce(v_member, false)
     and not public.password_attempt(v_id, public.password_ok(v_hash, p_password)) then
    return null; -- wrong password (counted)
  end if;
  if v_char is not null and exists (
    select 1 from public.session_members m where m.session_id = v_id and m.user_id <> auth.uid() and not m.removed and lower(m.character) = lower(v_char)
  ) then
    raise exception 'esse personagem já está na sessão com outra conta' using errcode = 'P0001', hint = 'character_taken';
  end if;
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), v_char)
  on conflict (session_id, user_id) do update set character = coalesce(excluded.character, public.session_members.character);
  return v_id;
end $$;

drop function if exists public.unlock_report(uuid, text);
/** ok = the password was right (report may still be null while the analysis runs). */
create function public.unlock_report(p_session uuid, p_password text) returns table (report jsonb, can_delete boolean, ok boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare x public.session_secrets; v_deleted timestamptz; v_caller boolean; v_join boolean;
begin
  select s.deleted_at into v_deleted from public.sessions s where s.id = p_session;
  if not found or v_deleted is not null then return; end if;
  select * into x from public.session_secrets where session_id = p_session;
  v_caller := public.password_ok(x.caller_hash, p_password);
  v_join := public.password_ok(x.join_hash, p_password);
  if not public.password_attempt(p_session, v_caller or v_join) then
    return query select null::jsonb, false, false;
    return;
  end if;
  return query select (select r.report from public.reports r where r.session_id = p_session), v_caller, true;
end $$;
grant execute on function public.unlock_report(uuid, text) to anon, authenticated;

drop function if exists public.delete_session(uuid, text);
/** true = deleted; false = wrong caller password (counted). */
create function public.delete_session(p_session uuid, p_caller_password text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare x public.session_secrets;
begin
  if not public.was_session_caller(p_session) then
    select * into x from public.session_secrets where session_id = p_session;
    if not public.password_attempt(p_session, public.password_ok(x.caller_hash, p_caller_password)) then return false; end if;
  end if;
  update public.sessions set deleted_at = now(), closed_at = coalesce(closed_at, now()) where id = p_session;
  return true;
end $$;
grant execute on function public.delete_session(uuid, text) to anon, authenticated;
