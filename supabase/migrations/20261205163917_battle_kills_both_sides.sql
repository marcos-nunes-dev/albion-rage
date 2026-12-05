-- A battle's kills on the public list: every death of the fight, both sides (what its killboard counts),
-- not only the recording side's kills (a lost 10-death fight showed "1"). The worker writes it so from now
-- on; the battles already there get it from their guilds' deaths. Nothing is removed.
update public.battles b
set summary = jsonb_set(b.summary, '{kills}', to_jsonb(g.deaths))
from (
  select id, (select coalesce(sum((x->>'deaths')::int), 0) from jsonb_array_elements(summary->'guilds') x) as deaths
  from public.battles
  where jsonb_typeof(summary->'guilds') = 'array' and jsonb_array_length(summary->'guilds') > 0
) g
where b.id = g.id and (b.summary->>'kills')::int is distinct from g.deaths;
