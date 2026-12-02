-- Reports move from the database to storage, gzipped (~8x smaller than the jsonb, in the plan's cheap
-- space): reports/sessions/<id>.json.gz and reports/battles/<id>.json.gz in a private bucket. Who may
-- read one is still decided here, as before (open sessions, unlock_report's password, deleted ones
-- gone); only then the site's server fetches the file. report_stored says the file is there; the
-- reports already in the database stay where they are (nothing is deleted), new ones are not kept here.
alter table public.reports add column if not exists report_stored boolean not null default false;
alter table public.battles add column if not exists report_stored boolean not null default false;

insert into storage.buckets (id, name, public, file_size_limit)
values ('reports', 'reports', false, 52428800)
on conflict (id) do nothing;
-- no policy on its objects: only the worker and the site's server (service key) read and write them
