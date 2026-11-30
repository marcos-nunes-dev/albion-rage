-- 1. A member cannot take over a role by renaming: once a member has a character, changing it to a name
--    the session gives a role to (caller, sub-callers, defense callers) is refused. The first name a
--    member gets (the app sets it from the game when they log in) is unchanged.
create or replace function public.role_name_taken(p_session uuid, p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sessions s
    where s.id = p_session and (
      lower(coalesce(s.caller, '')) = lower(p_name)
      or exists (select 1 from jsonb_array_elements(coalesce(s.callers, '[]'::jsonb)) c where lower(c->>'name') = lower(p_name))
      or exists (select 1 from jsonb_array_elements(coalesce(s.defense_callers, '[]'::jsonb)) d where lower(d->>'name') = lower(p_name))
    )
  )
$$;
revoke all on function public.role_name_taken(uuid, text) from public, anon, authenticated;

create or replace function public.set_my_character(p_session uuid, p_character text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_char text := nullif(trim(coalesce(p_character, '')), ''); v_current text;
begin
  if v_char is null or not public.is_session_member(p_session) then return; end if;
  if exists (
    select 1 from public.session_members m
    where m.session_id = p_session and m.user_id <> auth.uid() and not m.removed and lower(m.character) = lower(v_char)
  ) then
    raise exception 'esse personagem já está na sessão com outra conta' using errcode = 'P0001', hint = 'character_taken';
  end if;
  select m.character into v_current from public.session_members m where m.session_id = p_session and m.user_id = auth.uid();
  if v_current is not null and lower(v_current) <> lower(v_char) and public.role_name_taken(p_session, v_char) then
    raise exception 'esse personagem tem um papel na sessão: entre com ele desde o início' using errcode = 'P0001', hint = 'character_taken';
  end if;
  update public.session_members set character = v_char where session_id = p_session and user_id = auth.uid();
end $$;

-- 2. Upload quota (a runaway or abusive client must not fill the free storage): at most 2000 files per
--    user in 24 h and 20000 per session. A real night of ZvZ is a few hundred.
create or replace function public.recordings_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.recordings r where r.user_id = new.user_id and r.uploaded_at > now() - interval '24 hours') >= 2000 then
      raise exception 'limite de envios atingido: tente de novo mais tarde' using errcode = 'P0001', hint = 'quota';
    end if;
    if new.session_id is not null and (select count(*) from public.recordings r where r.session_id = new.session_id) >= 20000 then
      raise exception 'limite de gravações da sessão atingido' using errcode = 'P0001', hint = 'quota';
    end if;
  end if;
  return new;
end $$;
create trigger recordings_quota before insert on public.recordings for each row execute function public.recordings_quota();
create index if not exists recordings_user_uploaded on public.recordings (user_id, uploaded_at);
