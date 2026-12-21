-- Who called is its own answer in the app's send menu (0.14.0): a brawl has a shotcaller too, and naming them
-- must not mark the fight a count (2026-12-21 audit A-16-5: the only way to name the caller was "Com contagem:
-- quem contava", so brawl guilds marked their fights count). send_past_fight accepted callers only with
-- 'count'; now with any style (or none). The style mark still comes only from p_declared_style. Older apps send
-- callers with 'count' only, which stays valid.
create or replace function public.send_past_fight(
  p_character text, p_guild text, p_comp text, p_from timestamptz, p_to timestamptz, p_callers jsonb, p_declared_style text
)
returns table(session_id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_code text;
begin
  if p_declared_style is not null and p_declared_style not in ('count', 'brawl') then
    raise exception 'estilo inválido' using errcode = 'P0001', hint = 'bad_style';
  end if;
  if p_callers is null or jsonb_typeof(p_callers) <> 'array' or pg_column_size(p_callers) >= 16384 then
    raise exception 'papéis grandes demais' using errcode = 'P0001', hint = 'too_big';
  end if;
  -- who called: at most 4, each a name of 1-64 characters; a call skill (dropSlot) only with a count
  if jsonb_array_length(p_callers) > 4
     or exists (select 1 from jsonb_array_elements(p_callers) e
                where jsonb_typeof(e) <> 'object' or coalesce(length(e->>'name'), 0) not between 1 and 64
                   or (p_declared_style is distinct from 'count' and e->>'dropSlot' is not null)) then
    raise exception 'quem chamou inválido' using errcode = 'P0001', hint = 'bad_callers';
  end if;
  select o.session_id, o.code into v_id, v_code
  from public.open_past_session(p_character, p_guild, p_comp, null, null, null, p_from, p_to) o;
  update public.sessions set callers = p_callers, declared_style = p_declared_style, roles_at = now() where id = v_id;
  return query select v_id, v_code;
end $$;

revoke all on function public.send_past_fight(text, text, text, timestamptz, timestamptz, jsonb, text) from public, anon;
grant execute on function public.send_past_fight(text, text, text, timestamptz, timestamptz, jsonb, text) to authenticated;
