-- Multi-user hardening (review of sessions, uploads, worker and security). Adds only: no rows or
-- columns are removed. Dropped are the unused guild-era policies and session_info (recreated with a
-- new column).

-- 1. Worker attempts: a session or battle whose analysis crashes the worker (out of memory, timeout)
--    is not picked up forever; it waits for something new after 3 attempts.
alter table public.reports add column if not exists attempts integer not null default 0;
alter table public.reports add column if not exists attempt_at timestamptz;
alter table public.battles add column if not exists attempts integer not null default 0;
alter table public.battles add column if not exists attempt_at timestamptz;

create or replace function public.begin_analysis(p_session uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.reports (session_id, attempts, attempt_at) values (p_session, 1, now())
  on conflict (session_id) do update set attempts = public.reports.attempts + 1, attempt_at = now();
$$;
revoke all on function public.begin_analysis(uuid) from public, anon, authenticated;
grant execute on function public.begin_analysis(uuid) to service_role;

create or replace function public.begin_battle_rebuild(p_battle uuid) returns void
language sql security definer set search_path = '' as $$
  update public.battles set attempts = attempts + 1, attempt_at = now() where id = p_battle;
$$;
revoke all on function public.begin_battle_rebuild(uuid) from public, anon, authenticated;
grant execute on function public.begin_battle_rebuild(uuid) to service_role;

-- 2. What the worker analyzes: not deleted sessions; not while uploads are still landing (30 s quiet);
--    a version bump re-analyzes the last 30 days only; crashed 3 times = wait for a new upload/role.
create or replace function public.sessions_to_analyze(p_version text) returns table (session_id uuid)
language sql stable security definer set search_path = '' as $$
  select s.id
  from public.sessions s
  join public.recordings r on r.session_id = s.id
  left join public.reports p on p.session_id = s.id
  where s.deleted_at is null
  group by s.id, s.roles_at, p.generated_at, p.corrections_at, p.analysis_version, p.attempts, p.attempt_at
  having max(r.uploaded_at) < now() - interval '30 seconds'
     and (
          p.generated_at is null
       or max(r.uploaded_at) > p.generated_at
       or coalesce(p.corrections_at, '-infinity') > p.generated_at
       or coalesce(s.roles_at, '-infinity') > p.generated_at
       or (p.analysis_version is distinct from p_version and max(r.uploaded_at) > now() - interval '30 days')
     )
     and not (
          coalesce(p.attempts, 0) >= 3
      and p.attempt_at > max(r.uploaded_at)
      and p.attempt_at > coalesce(s.roles_at, '-infinity')
     )
  order by max(r.uploaded_at)
$$;
revoke all on function public.sessions_to_analyze(text) from public, anon, authenticated;
grant execute on function public.sessions_to_analyze(text) to service_role;

create or replace function public.battles_to_rebuild(p_version text) returns table (battle_id uuid)
language sql stable security definer set search_path = '' as $$
  select b.id
  from public.battles b
  where exists (select 1 from public.battle_sessions l where l.battle_id = b.id)
    and b.attempts < 3
    and (
      b.report_at is null
      or (b.report_version is distinct from p_version and b.end_at > now() - interval '30 days')
      or exists (
        select 1 from public.battle_sessions l
        join public.sessions s on s.id = l.session_id
        left join public.reports r on r.session_id = s.id
        where l.battle_id = b.id
          and (r.generated_at > b.report_at or s.deleted_at > b.report_at)
      )
    )
$$;
revoke all on function public.battles_to_rebuild(text) from public, anon, authenticated;
grant execute on function public.battles_to_rebuild(text) to service_role;

-- 3. The comp changing re-analyzes too (it changes the report like the roles do).
create or replace function public.update_session_roles(p_session uuid, p_caller text, p_callers jsonb, p_defense_callers jsonb, p_comp text, p_comp_config jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not public.is_session_caller(p_session) then raise exception 'só o caller muda os papéis' using errcode = '42501'; end if;
  if p_caller is not null then
    select m.user_id into v_user from public.session_members m
    where m.session_id = p_session and not m.removed and m.character = p_caller limit 1;
    if v_user is null then raise exception 'esse jogador não está na sessão' using errcode = 'P0001', hint = 'not_member'; end if;
  end if;
  update public.sessions set
    caller = coalesce(p_caller, caller),
    caller_user_id = coalesce(v_user, caller_user_id),
    callers = coalesce(p_callers, callers),
    defense_callers = coalesce(p_defense_callers, defense_callers),
    comp = coalesce(p_comp, comp),
    comp_config = coalesce(p_comp_config, comp_config),
    roles_at = case when p_callers is not null or p_defense_callers is not null or p_comp is not null or p_comp_config is not null then now() else roles_at end,
    caller_seen_at = now()
  where id = p_session;
end $$;

-- 4. session_info says whether this account runs the session (the app no longer guesses by character).
drop function if exists public.session_info(uuid);
create function public.session_info(p_session uuid)
returns table (
  id uuid, comp text, comp_config jsonb, caller text, callers jsonb, defense_callers jsonb,
  opener_character text, opened_at timestamptz, closed_at timestamptz, caller_seen_at timestamptz, i_am_caller boolean
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.comp, s.comp_config, s.caller, s.callers, s.defense_callers, s.opener_character, s.opened_at, s.closed_at, s.caller_seen_at,
         s.caller_user_id is not distinct from auth.uid()
  from public.sessions s
  where s.id = p_session and s.deleted_at is null and public.is_session_member(p_session)
$$;
revoke all on function public.session_info(uuid) from public, anon;
grant execute on function public.session_info(uuid) to authenticated;

-- 5. Membership: a deleted session takes no more uploads; the storage check uses the primary key.
create or replace function public.is_session_member(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.session_members m join public.sessions x on x.id = m.session_id
    where m.session_id = s and m.user_id = auth.uid() and not m.removed and x.deleted_at is null
  )
$$;
create or replace function public.is_session_member_text(s text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when s ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then public.is_session_member(s::uuid)
    else false
  end
$$;

-- 6. Passwords: the site's tries (report unlock, delete) have their own counter, so a stranger cannot
--    lock new players out of joining; a locked session refuses before any hashing (no CPU burn).
alter table public.session_secrets add column if not exists site_failures integer not null default 0;
alter table public.session_secrets add column if not exists site_locked_until timestamptz;

create or replace function public.site_password_locked(p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select site_locked_until > now() from public.session_secrets where session_id = p_session), false)
$$;
revoke all on function public.site_password_locked(uuid) from public, anon, authenticated;

create or replace function public.site_password_attempt(p_session uuid, p_ok boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_ok then
    update public.session_secrets set site_failures = 0, site_locked_until = null where session_id = p_session;
  else
    update public.session_secrets set
      site_failures = case when site_failures + 1 >= 8 then 0 else site_failures + 1 end,
      site_locked_until = case when site_failures + 1 >= 8 then now() + interval '10 minutes' else site_locked_until end
    where session_id = p_session;
  end if;
  return p_ok;
end $$;
revoke all on function public.site_password_attempt(uuid, boolean) from public, anon, authenticated;

create or replace function public.unlock_report(p_session uuid, p_password text)
returns table (report jsonb, can_delete boolean, ok boolean)
language plpgsql security definer set search_path = '' as $$
declare x public.session_secrets; v_deleted timestamptz; v_caller boolean; v_join boolean;
begin
  select s.deleted_at into v_deleted from public.sessions s where s.id = p_session;
  if not found or v_deleted is not null then return; end if;
  if public.site_password_locked(p_session) then
    raise exception 'muitas tentativas: espere alguns minutos' using errcode = 'P0001', hint = 'locked';
  end if;
  select * into x from public.session_secrets where session_id = p_session;
  v_caller := public.password_ok(x.caller_hash, p_password);
  v_join := public.password_ok(x.join_hash, p_password);
  if not public.site_password_attempt(p_session, v_caller or v_join) then
    return query select null::jsonb, false, false;
    return;
  end if;
  return query select (select r.report from public.reports r where r.session_id = p_session), v_caller, true;
end $$;

create or replace function public.delete_session(p_session uuid, p_caller_password text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare x public.session_secrets;
begin
  if not public.was_session_caller(p_session) then
    if public.site_password_locked(p_session) then
      raise exception 'muitas tentativas: espere alguns minutos' using errcode = 'P0001', hint = 'locked';
    end if;
    select * into x from public.session_secrets where session_id = p_session;
    if not public.site_password_attempt(p_session, public.password_ok(x.caller_hash, p_caller_password)) then return false; end if;
  end if;
  update public.sessions set deleted_at = now(), closed_at = coalesce(closed_at, now()) where id = p_session;
  return true;
end $$;

-- the app's join checks the lock before hashing too
create or replace function public.join_session(p_code text, p_character text, p_password text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_closed timestamptz; v_deleted timestamptz; v_removed boolean; v_hash text; v_member boolean; v_locked timestamptz;
  v_char text := nullif(trim(coalesce(p_character, '')), '');
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select c.session_id, s.closed_at, s.deleted_at, x.join_hash, x.locked_until into v_id, v_closed, v_deleted, v_hash, v_locked
  from public.session_codes c
  join public.sessions s on s.id = c.session_id
  left join public.session_secrets x on x.session_id = s.id
  where c.code = upper(trim(p_code));
  if v_id is null or v_deleted is not null then raise exception 'código inválido' using errcode = 'P0001', hint = 'bad_code'; end if;
  if v_closed is not null then raise exception 'sessão encerrada' using errcode = 'P0001', hint = 'closed'; end if;
  select m.removed, true into v_removed, v_member from public.session_members m where m.session_id = v_id and m.user_id = auth.uid();
  if v_removed then raise exception 'removido da sessão pelo caller' using errcode = 'P0001', hint = 'removed'; end if;
  if v_hash is not null and not coalesce(v_member, false) then
    if v_locked is not null and v_locked > now() then
      raise exception 'muitas tentativas: espere alguns minutos' using errcode = 'P0001', hint = 'locked';
    end if;
    if not public.password_attempt(v_id, public.password_ok(v_hash, p_password)) then return null; end if;
  end if;
  if v_char is not null and exists (
    select 1 from public.session_members m where m.session_id = v_id and m.user_id <> auth.uid() and not m.removed and lower(m.character) = lower(v_char)
  ) then
    raise exception 'esse personagem já está na sessão com outra conta' using errcode = 'P0001', hint = 'character_taken';
  end if;
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), v_char)
  on conflict (session_id, user_id) do update set character = coalesce(excluded.character, public.session_members.character);
  return v_id;
end $$;

-- 7. One character per session (two accounts joining with the same name at the same moment).
create unique index if not exists session_members_one_character
  on public.session_members (session_id, lower(character)) where not removed and character is not null;

-- 8. A recording row must point to its own folder (session/user), as the storage policies require.
alter table public.recordings drop constraint if exists recordings_path_in_own_folder;
alter table public.recordings add constraint recordings_path_in_own_folder
  check (storage_path like session_id::text || '/' || user_id::text || '/%');

-- 9. Upload size: one file at most 50 MB (a session part of a long ZvZ is a few MB).
update storage.buckets set file_size_limit = 52428800 where id = 'recordings';

-- 10. Sessions left open (caller crashed, forgot to close) close by themselves after 12 h quiet.
create or replace function public.close_stale_sessions() returns integer
language sql security definer set search_path = '' as $$
  with closed as (
    update public.sessions s set closed_at = now()
    where s.closed_at is null and s.deleted_at is null
      and s.opened_at < now() - interval '12 hours'
      and coalesce(s.caller_seen_at, s.opened_at) < now() - interval '12 hours'
      and not exists (select 1 from public.recordings r where r.session_id = s.id and r.uploaded_at > now() - interval '12 hours')
    returning 1
  )
  select count(*)::integer from closed
$$;
revoke all on function public.close_stale_sessions() from public, anon, authenticated;
grant execute on function public.close_stale_sessions() to service_role;

-- 11. Guild-era policies (guild_members is empty; sessions replaced guilds): no longer grant anything.
drop policy if exists "recordings of my guilds" on public.recordings;
drop policy if exists "upload own recordings" on storage.objects;
drop policy if exists "replace own recordings" on storage.objects;
drop policy if exists "read recordings of my guilds" on storage.objects;
drop policy if exists "admins manage members" on public.guild_members;
drop policy if exists "officers block members" on public.guild_members;
drop policy if exists "admins release characters" on public.characters;
