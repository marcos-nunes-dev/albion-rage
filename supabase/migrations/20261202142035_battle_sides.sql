-- Every side that recorded a battle gets its own report (reports/battles/<id>.side-<key>.json.gz; the
-- default side, with the most people recording, stays at reports/battles/<id>.json.gz). This lists them,
-- default first: [{key, label, accounts, sessions: [ids], players: [names]}]. Empty: one side only.
alter table public.battles add column if not exists sides jsonb not null default '[]'::jsonb;
