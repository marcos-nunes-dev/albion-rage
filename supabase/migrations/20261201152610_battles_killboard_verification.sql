-- A battle is listed on the site only after the game's own killboard confirms it (the deaths the
-- recordings saw happened, at that time, between those players) and the official fight is relevant.
-- Unlisted battles stay reachable by link (the session's page), marked as not verified.

alter table public.battles
  add column if not exists listed boolean not null default false,
  add column if not exists verified_at timestamptz,
  add column if not exists verification jsonb not null default '{}',
  add column if not exists verify_tries integer not null default 0,
  add column if not exists verify_at timestamptz default now();

create index if not exists battles_listed_recent on public.battles (start_at desc) where listed;
create index if not exists battles_to_verify on public.battles (verify_at) where verified_at is null;

-- The site's totals: listed battles only.
create or replace function public.battle_stats()
returns table (battles bigint, players bigint, kills bigint, seconds bigint, last_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select count(*), coalesce(sum(b.players), 0), coalesce(sum(b.kills), 0), coalesce(sum(b.duration_s), 0), max(b.start_at)
  from public.battles b
  where b.listed
$$;
