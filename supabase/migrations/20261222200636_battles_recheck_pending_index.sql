-- Confirmed battles waiting for a check again of the killboard (a session joined after the confirmation,
-- worker killboard.ts recheckBattles): the worker's query each pass reads only these, by verify_at.
create index if not exists battles_recheck_pending
  on public.battles (verify_at)
  where verified_at is not null and (verification -> 'recheck' ->> 'pending') = 'true';
