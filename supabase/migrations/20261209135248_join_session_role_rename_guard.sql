-- A member could not rename into a role name through set_my_character, but joining again (no password for
-- a member) renamed them through join_session with no such check, and claim_caller then gave them the
-- caller role. join_session applies the same refusal when an existing member's character changes.
create or replace function public.join_session(p_code text, p_character text, p_password text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_closed timestamptz; v_deleted timestamptz; v_removed boolean; v_hash text; v_member boolean; v_locked timestamptz;
  v_char text := nullif(trim(coalesce(p_character, '')), ''); v_current text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select c.session_id, s.closed_at, s.deleted_at, x.join_hash, x.locked_until into v_id, v_closed, v_deleted, v_hash, v_locked
  from public.session_codes c
  join public.sessions s on s.id = c.session_id
  left join public.session_secrets x on x.session_id = s.id
  where c.code = upper(trim(p_code));
  if v_id is null or v_deleted is not null then raise exception 'código inválido' using errcode = 'P0001', hint = 'bad_code'; end if;
  if v_closed is not null then raise exception 'sessão encerrada' using errcode = 'P0001', hint = 'closed'; end if;
  select m.removed, true, m.character into v_removed, v_member, v_current from public.session_members m where m.session_id = v_id and m.user_id = auth.uid();
  if v_removed then raise exception 'removido da sessão pelo caller' using errcode = 'P0001', hint = 'removed'; end if;
  if v_hash is not null and not coalesce(v_member, false) then
    if v_locked is not null and v_locked > now() then
      raise exception 'muitas tentativas: espere alguns minutos' using errcode = 'P0001', hint = 'locked';
    end if;
    if not public.password_attempt(v_id, public.password_ok(v_hash, p_password)) then return null; end if;
  end if;
  if v_char is not null and exists (
    select 1 from public.session_members m where m.session_id = v_id and m.user_id <> auth.uid() and not m.removed and lower(m.character) = lower(v_char)
  ) then
    raise exception 'esse personagem já está na sessão com outra conta' using errcode = 'P0001', hint = 'character_taken';
  end if;
  if v_char is not null and v_current is not null and lower(v_current) <> lower(v_char) and public.role_name_taken(v_id, v_char) then
    raise exception 'esse personagem tem um papel na sessão: entre com ele desde o início' using errcode = 'P0001', hint = 'character_taken';
  end if;
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), v_char)
  on conflict (session_id, user_id) do update set character = coalesce(excluded.character, public.session_members.character);
  return v_id;
end $$;
