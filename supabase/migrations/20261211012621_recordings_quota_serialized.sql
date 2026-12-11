-- The recordings budget (20261211001629_recordings_storage_retained_budget.sql) was checked by the upload
-- policy alone: it sums what the bucket already holds, without the file being written and without a lock,
-- so uploads sent at the same time each saw the same total and all went in. Now a trigger on the file's
-- row checks it again when the row is written, one writer at a time (an advisory lock per account, then
-- one for the bucket), counting the new file's own size:
--  * storage-api (v1.98.8, the version in use) writes the row after the bytes are stored, in its own
--    transaction, with metadata.size set (the probe before the upload carries only metadata.contentLength,
--    the size the client declared: used when size is absent, so most refusals come before any byte goes up);
--  * a refusal raises 42501 "row-level security", read by storage-api as the same 403 as the policy's (the
--    app reads it as before), and storage-api then deletes the bytes it stored;
--  * the row is written by storage-api as the database owner, so the account is read from the path
--    (<session>/<user>/<file>), never from auth.uid().
-- The limits stay in one place: recording_quota_fits below, read by the policy and by the trigger.
-- account_has_analysis now needs a fight checked against the official killboard (battles.verified_at): a
-- report alone is made from whatever the account uploaded.

create or replace function public.account_has_analysis(p_user uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.recordings rec
    join public.reports r on r.session_id = rec.session_id
    join public.battle_sessions bs on bs.session_id = rec.session_id
    join public.battles b on b.id = bs.battle_id
    where rec.user_id = p_user
      and r.error is null and r.generated_at is not null and r.recordings > 0
      and b.verified_at is not null
  )
$$;
revoke all on function public.account_has_analysis(uuid) from public, anon, authenticated;

-- A file row's size in bytes: metadata.size once stored, else the declared contentLength; 0 when neither.
create or replace function public.recording_object_size(p_metadata jsonb)
returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(
    case when p_metadata->>'size' ~ '^[0-9]{1,15}$' then (p_metadata->>'size')::bigint end,
    case when p_metadata->>'contentLength' ~ '^[0-9]{1,15}$' then (p_metadata->>'contentLength')::bigint end,
    0)
$$;
revoke all on function public.recording_object_size(jsonb) from public, anon, authenticated;

-- Whether an account may keep `p_bytes` more bytes in one more file (p_except: the file being replaced,
-- not counted). The sizes of the budget, in one place:
--  * each account may keep 200 MB, 40 MB while none of its recordings went into a checked fight;
--  * the bucket as a whole may keep 700 MB;
--  * at most 2000 files written by an account in 24 h.
create or replace function public.recording_quota_fits(p_account text, p_except text, p_bytes bigint)
returns boolean
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) filter (where coalesce(o.updated_at, o.created_at) > now() - interval '24 hours') + 1 <= 2000
        and coalesce(sum(public.recording_object_size(o.metadata)), 0) + p_bytes
            <= case
                 when p_account ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                      and public.account_has_analysis(p_account::uuid) then 200
                 else 40
               end * 1024 * 1024
     from storage.objects o
     where o.bucket_id = 'recordings'
       and (storage.foldername(o.name))[2] = p_account
       and o.name is distinct from p_except)
    and
    (select coalesce(sum(public.recording_object_size(o.metadata)), 0) + p_bytes <= 700 * 1024 * 1024
     from storage.objects o
     where o.bucket_id = 'recordings'
       and o.name is distinct from p_except)
$$;
revoke all on function public.recording_quota_fits(text, text, bigint) from public, anon, authenticated;

-- The policy's check (before the upload): room for at least one more byte in one more file.
create or replace function public.recording_upload_quota_ok()
returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public.recording_quota_fits(auth.uid()::text, null, 1)
$$;
revoke execute on function public.recording_upload_quota_ok() from public, anon;
grant execute on function public.recording_upload_quota_ok() to authenticated;

-- The check when the file's row is written, its own size counted, one writer at a time.
create or replace function public.recordings_quota_guard()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_account text := coalesce((storage.foldername(new.name))[2], '');
  v_size bigint := public.recording_object_size(new.metadata);
begin
  if new.bucket_id is distinct from 'recordings' then
    return new;
  end if;
  -- a row changed without growing (its metadata touched, the same file): nothing to check
  if tg_op = 'UPDATE' and new.name = old.name and v_size <= public.recording_object_size(old.metadata) then
    return new;
  end if;
  -- the account's writers one at a time, then the bucket's (always in this order: no deadlock); held
  -- until the row's transaction ends, so the next writer counts this file
  perform pg_advisory_xact_lock(hashtext('recordings_quota_account'), hashtext(v_account));
  perform pg_advisory_xact_lock(hashtext('recordings_quota_bucket'), 0);
  if not public.recording_quota_fits(v_account, new.name, v_size) then
    raise exception 'new row violates row-level security policy for table "objects" (recordings quota)'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.recordings_quota_guard() from public, anon, authenticated;

drop trigger if exists recordings_quota_guard on storage.objects;
create trigger recordings_quota_guard
  before insert or update on storage.objects
  for each row
  when (new.bucket_id = 'recordings')
  execute function public.recordings_quota_guard();

notify pgrst, 'reload schema';
