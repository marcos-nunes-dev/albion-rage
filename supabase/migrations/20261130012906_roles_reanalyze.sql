-- A role change (callers, defense callers) during the session rebuilds the report: roles only help the
-- analysis find drops, so new roles must reach the report even without new uploads. The worker stamps
-- generated_at with the later of the last upload and this, both on the database clock (no loop).

alter table public.sessions add column if not exists roles_at timestamptz;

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
    roles_at = case when p_callers is not null or p_defense_callers is not null then now() else roles_at end,
    caller_seen_at = now()
  where id = p_session;
end $$;

create or replace function public.sessions_to_analyze(p_version text) returns table (session_id uuid)
language sql stable security definer set search_path = '' as $$
  select s.id
  from public.sessions s
  join public.recordings r on r.session_id = s.id
  left join public.reports p on p.session_id = s.id
  group by s.id, p.generated_at, p.corrections_at, p.analysis_version
  having p.generated_at is null
      or max(r.uploaded_at) > p.generated_at
      or coalesce(p.corrections_at, '-infinity') > p.generated_at
      or coalesce(s.roles_at, '-infinity') > p.generated_at
      or p.analysis_version is distinct from p_version
$$;
