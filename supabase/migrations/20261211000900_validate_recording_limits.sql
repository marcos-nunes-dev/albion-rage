-- Validates the constraints added NOT VALID by 20261211000100_recordings_path_allowlist.sql and
-- 20261211000300_session_and_recording_size_limits.sql, once no existing row breaks them. Check first (each
-- must be 0):
--   select count(*) from public.recordings where not public.recording_path_ok(storage_path);
--   select count(*) from public.recordings where not (pg_column_size(meta) < 4096 and length(character) <= 64
--     and coalesce(length(guild_slug), 0) <= 64 and coalesce(length(server), 0) <= 128 and coalesce(length(cluster), 0) <= 128);
--   select count(*) from public.sessions where not (coalesce(pg_column_size(comp_config), 0) < 16384
--     and coalesce(pg_column_size(callers), 0) < 16384 and coalesce(pg_column_size(defense_callers), 0) < 16384
--     and coalesce(length(opener_character), 0) <= 64 and coalesce(length(caller), 0) <= 64
--     and coalesce(length(comp), 0) <= 64 and coalesce(length(scope_name), 0) <= 64);
--   select count(*) from public.session_members where length(character) > 64;
-- Validating an already valid constraint does nothing, so this runs again safely.
alter table public.recordings validate constraint recordings_path_allowlist;
alter table public.recordings validate constraint recordings_sizes;
alter table public.sessions validate constraint sessions_sizes;
alter table public.session_members validate constraint session_members_sizes;
