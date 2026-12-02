-- uploaded_at is the server's time of the last upload of the file, set on every insert/update. Marking a
-- recording as purged is not an upload: it must keep its time, or every purged recording would look new
-- and send its session to a re-analysis without the files (losing its fights from the report). A real
-- re-upload brings the file back: purged_at clears.
create or replace function public.recordings_uploaded_now() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.purged_at is distinct from old.purged_at then
    new.uploaded_at := old.uploaded_at;
  else
    new.uploaded_at := now();
    new.purged_at := null;
  end if;
  return new;
end $$;
