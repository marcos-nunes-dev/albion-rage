-- The public listing sorted by duration (/batalhas?ordem=duracao) had no index, unlike players and kills:
-- every such page sorted all the battles. Same shape as battles_players / battles_kills.

create index if not exists battles_duration on public.battles (duration_s desc, start_at desc);
