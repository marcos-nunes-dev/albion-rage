-- When the analysis changes (new grading, new metrics), every report must be rebuilt from the
-- recordings, not only those with new uploads. The worker stamps the version it analyzed with.

alter table public.reports add column if not exists analysis_version text;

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
      or p.analysis_version is distinct from p_version
$$;
revoke all on function public.sessions_to_analyze(text) from public, anon, authenticated;
grant execute on function public.sessions_to_analyze(text) to service_role;
