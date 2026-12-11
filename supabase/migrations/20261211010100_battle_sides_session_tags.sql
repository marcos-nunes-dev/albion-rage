-- battles.sides is public, and each side lists its sessions: since the worker names them by the sha256 of
-- the id (battle-report.ts sessionTag), but rows written before kept the raw ids, readable by anyone. Each
-- raw id still there becomes its tag: encode(sha256(convert_to(id, 'UTF8')), 'hex'), what session_battles
-- matches already (it accepts both forms). Only entries shaped like an id change; a tag (64 hex digits) never
-- matches, so running it again changes nothing. Nothing is lost: the sessions of a battle stay in
-- battle_sessions, and a rebuild writes the tags anyway.

update public.battles b
set sides = (
  select jsonb_agg(
    case
      when jsonb_typeof(x->'sessions') = 'array' then jsonb_set(x, '{sessions}', (
        select coalesce(jsonb_agg(
          case
            when jsonb_typeof(s) = 'string' and (s #>> '{}') ~ '^[0-9a-f-]{36}$'
              then to_jsonb(encode(sha256(convert_to(s #>> '{}', 'UTF8')), 'hex'))
            else s
          end order by o), '[]'::jsonb)
        from jsonb_array_elements(x->'sessions') with ordinality as e(s, o)))
      else x
    end order by i)
  from jsonb_array_elements(b.sides) with ordinality as t(x, i))
where jsonb_typeof(b.sides) = 'array'
  and jsonb_array_length(b.sides) > 0
  and exists (
    select 1
    from jsonb_array_elements(b.sides) x
    cross join lateral jsonb_array_elements(case when jsonb_typeof(x->'sessions') = 'array' then x->'sessions' else '[]'::jsonb end) s
    where jsonb_typeof(s) = 'string' and (s #>> '{}') ~ '^[0-9a-f-]{36}$'
  );
