-- The upload quota (recordings_quota) counts public.recordings rows, but the storage insert policy never
-- required a row: files uploaded without one escaped the quota (and the purge, which walks the rows).
-- The storage insert now applies the same daily count, plus a byte budget, to the user's own files.
-- Real files so far: at most 3.2 MB each and 74 per user a day; the per-file limit drops from 50 MB to 25 MB.
create or replace function public.recording_upload_quota_ok()
returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 2000 and coalesce(sum((o.metadata->>'size')::bigint), 0) < 500 * 1024 * 1024
  from storage.objects o
  where o.bucket_id = 'recordings'
    and (storage.foldername(o.name))[2] = auth.uid()::text
    and o.created_at > now() - interval '24 hours'
$$;
revoke execute on function public.recording_upload_quota_ok() from public, anon;
grant execute on function public.recording_upload_quota_ok() to authenticated;

drop policy if exists "members upload session files" on storage.objects;
create policy "members upload session files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'recordings'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_session_member_text((storage.foldername(name))[1])
    and public.recording_upload_quota_ok()
  );

update storage.buckets set file_size_limit = 25 * 1024 * 1024 where id = 'recordings';
