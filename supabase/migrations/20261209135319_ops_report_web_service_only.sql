-- ops_report's anonymous budget (300 rows a minute) was one bucket shared by everyone holding the public
-- anon key, the site's own server included: a stranger could drain it (the site's rows dropped silently)
-- and write rows as 'web' that ops_health shows as the site's. The site now reports with the service key:
-- only service_role may report as 'web', and it has no per-minute budget; anon and users report as 'app'.
create or replace function public.ops_report(p_service text, p_kind text, p_ok boolean default true, p_ref text default null, p_duration_ms integer default null, p_detail jsonb default '{}'::jsonb, p_version text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_service boolean := coalesce(auth.role(), '') = 'service_role';
  v_limit int := case when auth.uid() is null then 300 else 30 end;
  v_recent int;
begin
  if p_service not in ('web', 'app') or (p_service = 'web' and not v_service) then
    raise exception 'service' using errcode = '22023';
  end if;
  if not v_service then
    select count(*) into v_recent from public.ops_runs r
    where r.at > now() - interval '1 minute' and r.service = p_service
      and (r.user_id = auth.uid() or (auth.uid() is null and r.user_id is null));
    if v_recent >= v_limit then
      return;
    end if;
  end if;
  insert into public.ops_runs (service, kind, ok, ref, duration_ms, detail, version, user_id)
  values (p_service, left(p_kind, 40), coalesce(p_ok, true), left(p_ref, 120), p_duration_ms,
          case when pg_column_size(coalesce(p_detail, '{}'::jsonb)) < 8000 then coalesce(p_detail, '{}'::jsonb) else '{"truncated":true}'::jsonb end,
          left(p_version, 40), auth.uid());
end $$;
