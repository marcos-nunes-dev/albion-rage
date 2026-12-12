--
-- What the sender marked when sending a fight from the app ("Como foi o call?"): 'brawl' (no count) or
-- 'count' (a caller picked on purpose); null: "Não sei", or an older app. A clue for the fight's style
-- (packages/analysis styles.ts), for the sender's side only. Written once, when the fight is sent
-- (send_past_fight): no RPC changes it afterwards (no re-analysis loop by flipping it).

alter table public.sessions add column if not exists declared_style text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sessions_declared_style' and conrelid = 'public.sessions'::regclass) then
    alter table public.sessions add constraint sessions_declared_style check (declared_style is null or declared_style in ('count', 'brawl'));
  end if;
end $$;

-- Opens the past session (every open_past_session check: window, 7 days, sizes, daily quota), sets who called
-- and the sender's mark, in one transaction: no orphan session when the second step fails. The old RPCs stay
-- for older apps.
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
  -- who counted: only with a count, at most 4, each a name of 1-64 characters
  if jsonb_array_length(p_callers) > 4
     or (p_declared_style is distinct from 'count' and jsonb_array_length(p_callers) > 0)
     or exists (select 1 from jsonb_array_elements(p_callers) e
                where jsonb_typeof(e) <> 'object' or coalesce(length(e->>'name'), 0) not between 1 and 64) then
    raise exception 'quem chamou inválido' using errcode = 'P0001', hint = 'bad_callers';
  end if;
  select o.session_id, o.code into v_id, v_code
  from public.open_past_session(p_character, p_guild, p_comp, null, null, null, p_from, p_to) o;
  update public.sessions set callers = p_callers, declared_style = p_declared_style, roles_at = now() where id = v_id;
  return query select v_id, v_code;
end $$;

revoke all on function public.send_past_fight(text, text, text, timestamptz, timestamptz, jsonb, text) from public, anon;
grant execute on function public.send_past_fight(text, text, text, timestamptz, timestamptz, jsonb, text) to authenticated;
