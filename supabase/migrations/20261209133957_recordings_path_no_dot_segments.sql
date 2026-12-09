-- recordings.storage_path is resolved as a URL by the storage client (dot segments collapse), so the
-- prefix check of recordings_path_in_own_folder alone let 'sid/uid/../../other/user/file' make the
-- worker read another session's file with the service key. Refuse '.', '..' and empty segments.
alter table public.recordings
  add constraint recordings_path_no_dot_segments
  check (storage_path !~ '(^|/)(\.{1,2})?(/|$)');
