-- Validates the constraints added NOT VALID by 20261211001616_recordings_path_allowlist.sql and
-- 20261211001739_session_and_recording_size_limits.sql, once no existing row breaks them (checked: 0 rows
-- each). Validating an already valid constraint does nothing, so this runs again safely.
alter table public.recordings validate constraint recordings_path_allowlist;
alter table public.recordings validate constraint recordings_sizes;
alter table public.sessions validate constraint sessions_sizes;
alter table public.session_members validate constraint session_members_sizes;
