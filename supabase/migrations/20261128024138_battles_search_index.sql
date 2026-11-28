-- The site searches battles with ilike '%term%' (guild, alliance, player): a trigram index keeps it fast.
create extension if not exists pg_trgm with schema extensions;
create index if not exists battles_search_trgm on public.battles using gin (search extensions.gin_trgm_ops);
