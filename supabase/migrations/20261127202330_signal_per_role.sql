-- set_my_signal: the attack signal (slot/key) and the defense key of a player are set separately.

drop function if exists public.set_my_signal(uuid, text, text);

create or replace function public.set_my_signal(p_session uuid, p_role text, p_drop_slot text, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_char text;
begin
  select m.character into v_char from public.session_members m where m.session_id = p_session and m.user_id = auth.uid() and not m.removed;
  if v_char is null then raise exception 'not a member' using errcode = '42501'; end if;
  if p_role = 'attack' then
    update public.sessions s set callers = (
      select coalesce(jsonb_agg(case when c ->> 'name' = v_char then c || jsonb_build_object('dropSlot', p_drop_slot, 'dropKey', p_key) else c end), '[]'::jsonb)
      from jsonb_array_elements(s.callers) c)
    where s.id = p_session;
  elsif p_role = 'defense' then
    update public.sessions s set defense_callers = (
      select coalesce(jsonb_agg(case when c ->> 'name' = v_char then c || jsonb_build_object('key', p_key) else c end), '[]'::jsonb)
      from jsonb_array_elements(s.defense_callers) c)
    where s.id = p_session;
  else
    raise exception 'role must be attack or defense';
  end if;
end $$;
