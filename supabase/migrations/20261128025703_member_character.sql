-- A member who joined before the game was running (deep link) has no character yet: without it the
-- member cannot use a role, claim the caller or be handed the session. The app sets it when the
-- character shows up (or changes); the same one-character-per-session rule as join_session applies.
create or replace function public.set_my_character(p_session uuid, p_character text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_char text := nullif(trim(coalesce(p_character, '')), '');
begin
  if v_char is null or not public.is_session_member(p_session) then return; end if;
  if exists (
    select 1 from public.session_members m
    where m.session_id = p_session and m.user_id <> auth.uid() and not m.removed and lower(m.character) = lower(v_char)
  ) then
    raise exception 'esse personagem já está na sessão com outra conta' using errcode = 'P0001', hint = 'character_taken';
  end if;
  update public.session_members set character = v_char where session_id = p_session and user_id = auth.uid();
end $$;
revoke all on function public.set_my_character(uuid, text) from public, anon;
grant execute on function public.set_my_character(uuid, text) to authenticated;
