-- The quiet time before analyzing a session (uploads still landing) becomes a parameter: the worker
-- waits 30 s; its tests, which upload and analyze at once, pass 0.
drop function if exists public.sessions_to_analyze(text);
create function public.sessions_to_analyze(p_version text, p_quiet interval default interval '30 seconds') returns table (session_id uuid)
language sql stable security definer set search_path = '' as $$
  select s.id
  from public.sessions s
  join public.recordings r on r.session_id = s.id
  left join public.reports p on p.session_id = s.id
  where s.deleted_at is null
  group by s.id, s.roles_at, p.generated_at, p.corrections_at, p.analysis_version, p.attempts, p.attempt_at
  having max(r.uploaded_at) <= now() - p_quiet
     and (
          p.generated_at is null
       or max(r.uploaded_at) > p.generated_at
       or coalesce(p.corrections_at, '-infinity') > p.generated_at
       or coalesce(s.roles_at, '-infinity') > p.generated_at
       or (p.analysis_version is distinct from p_version and max(r.uploaded_at) > now() - interval '30 days')
     )
     and not (
          coalesce(p.attempts, 0) >= 3
      and p.attempt_at > max(r.uploaded_at)
      and p.attempt_at > coalesce(s.roles_at, '-infinity')
     )
  order by max(r.uploaded_at)
$$;
revoke all on function public.sessions_to_analyze(text, interval) from public, anon, authenticated;
grant execute on function public.sessions_to_analyze(text, interval) to service_role;
