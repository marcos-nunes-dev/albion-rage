-- Whether a battle has its report, as a plain column: the site read report->>'format' to know it, and
-- that decompresses the whole report (megabytes) on every visit of the battle's page.
alter table public.battles add column if not exists has_report boolean generated always as (report is not null) stored;
