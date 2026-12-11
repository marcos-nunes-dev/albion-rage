-- A recording's file has one shape only: <session uuid>/<user uuid>/<file>, the file made of letters, digits,
-- '_', '-' and '.', never two dots in a row (the app names it <character>-<time>.<n>-<map>.sessao-<id8>-<from>
-- .p<k>.ndjson.gz). The storage client resolves the path as a URL, and refusing the dot segments alone
-- (recordings_path_no_dot_segments) left other spellings of them. The same rule as the worker's
-- recordingPathOk (apps/worker/src/storage-paths.ts), for the recordings rows and for the files.
create or replace function public.recording_path_ok(p text)
returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    p ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,254}$' and strpos(p, '..') = 0,
    false)
$$;
grant execute on function public.recording_path_ok(text) to anon, authenticated, service_role;

-- NOT VALID: new and changed rows are checked now; the existing ones are validated by
-- 20261211000900_validate_recording_limits.sql once no row breaks it.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'recordings_path_allowlist' and conrelid = 'public.recordings'::regclass) then
    alter table public.recordings add constraint recordings_path_allowlist check (public.recording_path_ok(storage_path)) not valid;
  end if;
end $$;

-- the files: only names of that shape go up (or are replaced)
drop policy if exists "members upload session files" on storage.objects;
create policy "members upload session files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'recordings'
    and public.recording_path_ok(name)
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_session_member_text((storage.foldername(name))[1])
    and public.recording_upload_quota_ok()
  );

drop policy if exists "members replace own session files" on storage.objects;
create policy "members replace own session files" on storage.objects for update to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[2] = auth.uid()::text and public.is_session_member_text((storage.foldername(name))[1]))
  with check (
    bucket_id = 'recordings'
    and public.recording_path_ok(name)
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_session_member_text((storage.foldername(name))[1])
    and public.recording_upload_quota_ok()
  );

notify pgrst, 'reload schema';
