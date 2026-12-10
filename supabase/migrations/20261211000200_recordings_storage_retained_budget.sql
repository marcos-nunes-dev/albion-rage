-- The recordings bucket shares the free plan's 1 GB with the reports, and its files stay 7 days. The
-- upload budget counted only what was written in the last 24 h (a whole week of writes could pile up,
-- and a few accounts reaching the shared daily figure stopped every upload). It now counts what the
-- bucket holds (files are removed 7 days after upload, or at once when the analysis refuses them):
--  * each account may keep 200 MB (the busiest real account writes ~26 MB a day: 7 days fit);
--  * an account none of whose recordings has gone into a report yet may keep 40 MB;
--  * the bucket as a whole may keep 700 MB (123 MB kept in 2026-12, ~36 MB written a day);
--  * still at most 2000 files written by an account in 24 h.
-- Sizes in one place: change them here (the app reads a refusal as "storage full, try later").

-- whether any recording of the account went into a report that was made without an error
create or replace function public.account_has_analysis(p_user uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.recordings rec
    join public.reports r on r.session_id = rec.session_id
    where rec.user_id = p_user and r.error is null and r.generated_at is not null and r.recordings > 0
  )
$$;
revoke all on function public.account_has_analysis(uuid) from public, anon, authenticated;

create or replace function public.recording_upload_quota_ok()
returns boolean
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) filter (where coalesce(o.updated_at, o.created_at) > now() - interval '24 hours') < 2000
        and coalesce(sum((o.metadata->>'size')::bigint), 0)
            < case when public.account_has_analysis(auth.uid()) then 200 else 40 end * 1024 * 1024
     from storage.objects o
     where o.bucket_id = 'recordings'
       and (storage.foldername(o.name))[2] = auth.uid()::text)
    and
    (select coalesce(sum((o.metadata->>'size')::bigint), 0) < 700 * 1024 * 1024
     from storage.objects o
     where o.bucket_id = 'recordings')
$$;
revoke execute on function public.recording_upload_quota_ok() from public, anon;
grant execute on function public.recording_upload_quota_ok() to authenticated;

-- A file the analysis refused (not a recording, past the size or line limits) is never part of a report:
-- the worker marks its row purged and removes it at once (analyze.ts, purgeRejectedFiles) instead of
-- keeping it 7 days against the budget. Only the file that was read: one written again since the row's
-- upload is a new file, analyzed on its own. True when the row was marked (the worker then removes it).
create or replace function public.recording_mark_rejected(p_path text, p_uploaded_at timestamptz)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_written timestamptz;
begin
  select coalesce(o.updated_at, o.created_at) into v_written
  from storage.objects o
  where o.bucket_id = 'recordings' and o.name = p_path;
  if v_written is not null and v_written > p_uploaded_at then return false; end if;
  update public.recordings set purged_at = now()
  where storage_path = p_path and uploaded_at = p_uploaded_at and purged_at is null;
  return found;
end $$;
revoke all on function public.recording_mark_rejected(text, timestamptz) from public, anon, authenticated;
grant execute on function public.recording_mark_rejected(text, timestamptz) to service_role;

notify pgrst, 'reload schema';
