-- The queues look only at what can still need work: sessions with an upload in the last 25 h, battles
-- created in the last 24 h (both through an index), instead of the whole history every 15 s.
create index if not exists battles_created on public.battles (created_at desc);

create or replace function public.claim_session_analysis(
  p_version text, p_quiet interval default '30 seconds', p_lease interval default '15 minutes', p_only uuid[] default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select s.id into v
  from public.sessions s
  left join public.reports p on p.session_id = s.id
  where s.deleted_at is null
    -- only the last day can need an analysis (files go 24 h after upload; a new upload is recent): the
    -- index on last_upload_at keeps this scan the size of a day, not of the whole history
    and s.last_upload_at > now() - interval '25 hours'
    and (p_only is null or s.id = any(p_only))
    and coalesce(p.claimed_until, '-infinity') < now()
    and (
         p.generated_at is null
      or s.last_upload_at > p.generated_at
      or coalesce(p.corrections_at, '-infinity') > p.generated_at
      -- roles and analysis versions re-analyze only while the files are still there
      or (coalesce(s.roles_at, '-infinity') > p.generated_at and s.last_upload_at > now() - interval '24 hours')
      or (p.analysis_version is distinct from p_version and s.last_upload_at > now() - interval '24 hours')
    )
    and (s.last_upload_at <= now() - p_quiet or coalesce(p.attempt_at, '-infinity') < now() - interval '10 minutes')
    and not (
         coalesce(p.attempts, 0) >= 3
     and p.attempt_at > s.last_upload_at
     and p.attempt_at > coalesce(s.roles_at, '-infinity')
    )
  order by
    (p.generated_at is null or s.last_upload_at > p.generated_at
      or coalesce(s.roles_at, '-infinity') > p.generated_at
      or coalesce(p.corrections_at, '-infinity') > p.generated_at) desc,
    s.last_upload_at desc
  limit 1
  for update of s skip locked;
  if v is not null then
    insert into public.reports (session_id, attempts, attempt_at, claimed_until) values (v, 1, now(), now() + p_lease)
    on conflict (session_id) do update
      set attempts = public.reports.attempts + 1, attempt_at = now(), claimed_until = now() + p_lease;
  end if;
  return v;
end $$;
