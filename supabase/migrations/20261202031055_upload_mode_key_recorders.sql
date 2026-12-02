-- Full or light upload for a stretch of a fight. Dozens of recorders of one fight upload nearly the same
-- events: the first few accounts (p_full) of a fight (same map and server, touching times, any session,
-- either side) send it whole, the others the light copy (what only they have; the whole file stays on
-- their PC). A recorder keeps the mode it started the fight with, so the coverage has no holes.
create index if not exists recordings_place_time on public.recordings (cluster, end_at);

create or replace function public.upload_mode(
  p_session uuid, p_server text, p_cluster text, p_start timestamptz, p_end timestamptz, p_full int default 8
) returns text
language plpgsql stable security definer set search_path = '' as $$
declare mine text; full_accounts int;
begin
  if auth.uid() is null or not public.is_session_member(p_session) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if p_cluster is null then
    return 'full';
  end if;
  select case when coalesce((r.meta->>'light')::boolean, false) then 'light' else 'full' end into mine
  from public.recordings r
  where r.user_id = auth.uid() and r.cluster = p_cluster
    and (p_server is null or r.server is null or r.server = p_server)
    and r.end_at >= p_start - interval '15 minutes' and r.start_at <= p_end + interval '15 minutes'
  order by r.id
  limit 1;
  if mine is not null then
    return mine;
  end if;
  select count(distinct r.user_id) into full_accounts
  from public.recordings r
  where r.cluster = p_cluster
    and (p_server is null or r.server is null or r.server = p_server)
    and r.end_at >= p_start - interval '15 minutes' and r.start_at <= p_end + interval '15 minutes'
    and not coalesce((r.meta->>'light')::boolean, false);
  return case when full_accounts < greatest(p_full, 1) then 'full' else 'light' end;
end $$;
revoke all on function public.upload_mode(uuid, text, text, timestamptz, timestamptz, int) from public, anon;
grant execute on function public.upload_mode(uuid, text, text, timestamptz, timestamptz, int) to authenticated;

notify pgrst, 'reload schema';
