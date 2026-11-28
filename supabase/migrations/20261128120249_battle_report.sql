-- One report per battle: the server analyzes the recordings of every open session that recorded the
-- fight together (all callers' calls help find the drops). Protected sessions keep their own report
-- behind their password and stay out of the public one.

alter table public.battles
  add column if not exists report jsonb,
  add column if not exists report_version text,
  add column if not exists report_at timestamptz,
  add column if not exists report_error text;

/** Battles whose consolidated report is missing or older than one of its sessions (or the analysis). */
create or replace function public.battles_to_rebuild(p_version text) returns table (battle_id uuid)
language sql stable security definer set search_path = '' as $$
  select b.id
  from public.battles b
  where exists (select 1 from public.battle_sessions l where l.battle_id = b.id)
    and (
      b.report_at is null
      or b.report_version is distinct from p_version
      or exists (
        select 1 from public.battle_sessions l
        join public.sessions s on s.id = l.session_id
        left join public.reports r on r.session_id = s.id
        where l.battle_id = b.id
          and (r.generated_at > b.report_at or s.deleted_at > b.report_at)
      )
    )
$$;
revoke all on function public.battles_to_rebuild(text) from public, anon, authenticated;
grant execute on function public.battles_to_rebuild(text) to service_role;
