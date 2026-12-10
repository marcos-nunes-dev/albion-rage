-- ops_report without the service key is open to anyone holding the public anon key: its rows could fill
-- the database (300 a minute, 8 KB each, kept 30 days). Without the service key now: detail up to 1 KB,
-- and the anonymous rows of everyone together at most 2000 an hour (the apps send a handful each). The
-- worker prunes anonymous app rows after 7 days (ops.ts). The site (service key) is unchanged.
create index if not exists ops_runs_anon_at on public.ops_runs (at desc) where user_id is null and service = 'app';

create or replace function public.ops_report(p_service text, p_kind text, p_ok boolean default true, p_ref text default null, p_duration_ms integer default null, p_detail jsonb default '{}'::jsonb, p_version text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_service boolean := coalesce(auth.role(), '') = 'service_role';
  v_limit int := case when auth.uid() is null then 300 else 30 end;
  v_detail jsonb := coalesce(p_detail, '{}'::jsonb);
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
    if auth.uid() is null then
      select count(*) into v_recent from public.ops_runs r
      where r.at > now() - interval '1 hour' and r.user_id is null and r.service = 'app';
      if v_recent >= 2000 then
        return;
      end if;
    end if;
    if jsonb_typeof(v_detail) <> 'object' or pg_column_size(v_detail) > 1024 then
      v_detail := '{"truncated":true}'::jsonb;
    end if;
  elsif pg_column_size(v_detail) >= 8000 then
    v_detail := '{"truncated":true}'::jsonb;
  end if;
  insert into public.ops_runs (service, kind, ok, ref, duration_ms, detail, version, user_id)
  values (p_service, left(p_kind, 40), coalesce(p_ok, true), left(p_ref, 120), p_duration_ms, v_detail,
          left(p_version, 40), auth.uid());
end $$;
revoke all on function public.ops_report(text, text, boolean, text, integer, jsonb, text) from public;
grant execute on function public.ops_report(text, text, boolean, text, integer, jsonb, text) to anon, authenticated, service_role;
