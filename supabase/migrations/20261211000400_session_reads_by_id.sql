-- A session is read by its id only, never listed. Step 1 of 2 (nothing is taken away yet): the functions
-- the site reads a session's report row and battles with, and the row policies through security definer
-- checks (they no longer read sessions or battle_sessions as the reader). Step 2
-- (20261211000500_sessions_not_listable.sql) takes the public's direct reads of sessions, reports and
-- battle_sessions away, once the site reading through these functions is deployed.

-- the session exists and was not deleted
create or replace function public.session_visible(p_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sessions s where s.id = p_id and s.deleted_at is null)
$$;
-- and its report is public (no password)
create or replace function public.session_open(p_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sessions s where s.id = p_id and s.deleted_at is null and not s.protected)
$$;
-- a battle is listed while at least one of its sessions is visible
create or replace function public.battle_visible(p_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.battle_sessions b join public.sessions s on s.id = b.session_id
    where b.battle_id = p_id and s.deleted_at is null
  )
$$;
revoke all on function public.session_visible(uuid) from public;
revoke all on function public.session_open(uuid) from public;
revoke all on function public.battle_visible(uuid) from public;
grant execute on function public.session_visible(uuid) to anon, authenticated, service_role;
grant execute on function public.session_open(uuid) to anon, authenticated, service_role;
grant execute on function public.battle_visible(uuid) to anon, authenticated, service_role;

drop policy if exists "public battles" on public.battles;
create policy "public battles" on public.battles for select to anon, authenticated using (public.battle_visible(id));
drop policy if exists "public battle sessions" on public.battle_sessions;
create policy "public battle sessions" on public.battle_sessions for select to anon, authenticated using (public.session_visible(session_id));
drop policy if exists "public reports" on public.reports;
create policy "public reports" on public.reports for select to anon, authenticated using (public.session_open(session_id));

-- A public session's report row (whether there is a report, its version), by id. Protected sessions: none
-- (the site reads theirs with the service key once the password is right).
create or replace function public.session_report_row(p_id uuid)
returns table (report_stored boolean, generated_at timestamptz, analysis_version text, error text)
language sql stable security definer set search_path = '' as $$
  select r.report_stored, r.generated_at, r.analysis_version, r.error
  from public.reports r
  where r.session_id = p_id and public.session_open(p_id)
$$;
-- The report of an old public session, kept in the row (before reports moved to storage, 2026-12-02).
create or replace function public.session_report_json(p_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select r.report from public.reports r where r.session_id = p_id and public.session_open(p_id)
$$;
-- The battles a visible session is linked to, with the side it recorded for (side_key; null when the
-- battle has one side). battles.sides names its sessions by the sha256 of their id (older rows: the id).
create or replace function public.session_battles(p_id uuid)
returns table (battle_index integer, id uuid, cluster text, start_at timestamptz, summary jsonb, sides jsonb, side_key text)
language sql stable security definer set search_path = '' as $$
  select l.battle_index, b.id, b.cluster, b.start_at, b.summary, b.sides,
    (select x->>'key'
     from jsonb_array_elements(case when jsonb_typeof(b.sides) = 'array' then b.sides else '[]'::jsonb end) x
     where jsonb_typeof(x->'sessions') = 'array'
       and ((x->'sessions') ? p_id::text or (x->'sessions') ? encode(sha256(convert_to(p_id::text, 'UTF8')), 'hex'))
     limit 1)
  from public.battle_sessions l
  join public.battles b on b.id = l.battle_id
  where l.session_id = p_id and public.session_visible(p_id)
  order by l.battle_index
$$;
revoke all on function public.session_report_row(uuid) from public;
revoke all on function public.session_report_json(uuid) from public;
revoke all on function public.session_battles(uuid) from public;
grant execute on function public.session_report_row(uuid) to anon, authenticated, service_role;
grant execute on function public.session_report_json(uuid) to anon, authenticated, service_role;
grant execute on function public.session_battles(uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
