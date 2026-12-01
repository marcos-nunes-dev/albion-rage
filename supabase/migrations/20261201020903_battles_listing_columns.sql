-- The public listing sorts and filters by size: numeric copies of the summary's numbers (generated,
-- so the analyzer keeps writing only `summary`), and the site's totals computed in the database.

create or replace function public.summary_int(s jsonb, k text) returns integer
language sql immutable parallel safe as $$
  select case when jsonb_typeof(s -> k) = 'number' then round((s ->> k)::numeric)::integer else 0 end
$$;

alter table public.battles
  add column if not exists players integer generated always as (public.summary_int(summary, 'players')) stored,
  add column if not exists kills integer generated always as (public.summary_int(summary, 'kills')) stored,
  add column if not exists duration_s integer generated always as (public.summary_int(summary, 'durationSeconds')) stored;

create index if not exists battles_players on public.battles (players desc, start_at desc);
create index if not exists battles_kills on public.battles (kills desc, start_at desc);

-- Totals over the battles the caller can see (row security applies: security invoker).
create or replace function public.battle_stats()
returns table (battles bigint, players bigint, kills bigint, seconds bigint, last_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select count(*), coalesce(sum(b.players), 0), coalesce(sum(b.kills), 0), coalesce(sum(b.duration_s), 0), max(b.start_at)
  from public.battles b
$$;

grant execute on function public.battle_stats() to anon, authenticated;
grant execute on function public.summary_int(jsonb, text) to anon, authenticated;
