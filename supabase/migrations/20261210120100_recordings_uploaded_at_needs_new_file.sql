-- uploaded_at is the server's time of the last upload of the recording's file. An update of the row is an
-- upload only when it names another file, or when its file was written again since the row's last upload
-- (the app re-saves a segment under the same name as the fight goes on: storage upsert, then the row).
-- Any other update (the row alone, or the worker marking a purge) keeps uploaded_at and purged_at: a row
-- touched without a new file never looks new (re-analyses, retention and the quota all read uploaded_at).
create or replace function public.recordings_uploaded_now() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_written timestamptz;
begin
  if tg_op = 'INSERT' then
    new.uploaded_at := now();
    new.purged_at := null;
    return new;
  end if;
  if new.purged_at is distinct from old.purged_at then
    new.uploaded_at := old.uploaded_at;
    return new;
  end if;
  if new.storage_path is distinct from old.storage_path then
    new.uploaded_at := now();
    new.purged_at := null;
    return new;
  end if;
  select coalesce(o.updated_at, o.created_at) into v_written
  from storage.objects o
  where o.bucket_id = 'recordings' and o.name = new.storage_path;
  if v_written is not null and v_written > old.uploaded_at then
    new.uploaded_at := now();
    new.purged_at := null;
  else
    new.uploaded_at := old.uploaded_at;
    new.purged_at := old.purged_at;
  end if;
  return new;
end $$;
revoke all on function public.recordings_uploaded_now() from public, anon, authenticated;
