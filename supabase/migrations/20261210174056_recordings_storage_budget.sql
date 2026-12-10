-- The recordings bucket shares the free plan's 1 GB with everything else, kept 7 days:
--  * each account may write 100 MB a day (was 500 MB; real accounts write a few MB), counted on the
--    files written in the last 24 h, replaced ones too (a replace kept the old created_at and escaped the
--    count), and replacing a file now passes the same check as uploading one;
--  * everyone together may write 500 MB a day, so a burst of accounts cannot fill the plan;
--  * files without a recording row (or whose row was purged), an hour after their last write, are listed
--    for the worker to remove (the purge walked the rows only);
--  * purged_at is the worker's: a client can no longer change it.
create or replace function public.recording_upload_quota_ok()
returns boolean
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) < 2000 and coalesce(sum((o.metadata->>'size')::bigint), 0) < 100 * 1024 * 1024
     from storage.objects o
     where o.bucket_id = 'recordings'
       and (storage.foldername(o.name))[2] = auth.uid()::text
       and coalesce(o.updated_at, o.created_at) > now() - interval '24 hours')
    and
    (select coalesce(sum((o.metadata->>'size')::bigint), 0) < 500 * 1024 * 1024
     from storage.objects o
     where o.bucket_id = 'recordings'
       and coalesce(o.updated_at, o.created_at) > now() - interval '24 hours')
$$;
revoke execute on function public.recording_upload_quota_ok() from public, anon;
grant execute on function public.recording_upload_quota_ok() to authenticated;

drop policy if exists "members replace own session files" on storage.objects;
create policy "members replace own session files" on storage.objects for update to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[2] = auth.uid()::text and public.is_session_member_text((storage.foldername(name))[1]))
  with check (
    bucket_id = 'recordings'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_session_member_text((storage.foldername(name))[1])
    and public.recording_upload_quota_ok()
  );

-- files nobody's row points at (or whose row is purged): the worker removes them (battles.ts)
create or replace function public.recording_orphan_files(p_limit integer default 100)
returns table (name text)
language sql stable security definer set search_path = '' as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'recordings'
    and coalesce(o.updated_at, o.created_at) < now() - interval '1 hour'
    and not exists (select 1 from public.recordings r where r.storage_path = o.name and r.purged_at is null)
  order by o.created_at
  limit greatest(1, least(coalesce(p_limit, 100), 1000))
$$;
revoke all on function public.recording_orphan_files(integer) from public, anon, authenticated;
grant execute on function public.recording_orphan_files(integer) to service_role;

create or replace function public.recordings_purged_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.purged_at is distinct from old.purged_at and current_user in ('anon', 'authenticated') then
    raise exception 'purged_at' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.recordings_purged_guard() from public, anon, authenticated;
drop trigger if exists recordings_purged_guard on public.recordings;
-- named to run before recordings_uploaded_now (same timing, alphabetical): it sees the client's own change
create trigger recordings_purged_guard before update on public.recordings
  for each row execute function public.recordings_purged_guard();

notify pgrst, 'reload schema';
