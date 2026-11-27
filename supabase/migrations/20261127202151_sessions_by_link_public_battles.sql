-- Sessions by link, roles set by the caller, public battles.
--
-- A session is joined with its code (link), not by guild: any players, any guilds, any number of
-- sessions at the same time. The caller (whoever opened it, or whom they hand it to) sets sub-callers
-- and defense callers; those roles only help identify drops and defenses. Once analysed, results are
-- public: anyone (signed in or not) lists the recent battles and opens their reports.
-- The guild tables of the first design stay (unused by the app) until their removal is approved.

-- --- sessions --------------------------------------------------------------------------------------

alter table public.sessions
  alter column scope_kind drop not null,
  alter column scope_slug drop not null,
  alter column scope_name drop not null,
  alter column opener_guild_slug drop not null,
  add column caller text,
  add column defense_callers jsonb not null default '[]',
  add column comp_config jsonb,
  add column caller_seen_at timestamptz;

comment on column public.sessions.callers is 'Attack callers: [{name, dropSlot, dropKey}], the caller first, then sub-callers.';
comment on column public.sessions.defense_callers is 'Defense callers: [{name, key}] (e.g. the key of an experienced player''s Demon Armor).';

/** The join code is a secret: never readable, only checked by join_session(). */
create table public.session_codes (
  session_id uuid primary key references public.sessions on delete cascade,
  code text not null unique
);
alter table public.session_codes enable row level security;

create table public.session_members (
  session_id uuid not null references public.sessions on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  character text,
  removed boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
alter table public.session_members enable row level security;

alter table public.recordings alter column guild_slug drop not null;

create or replace function public.is_session_member(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.session_members m where m.session_id = s and m.user_id = auth.uid() and not m.removed)
$$;

/** Same, from text (realtime topics, storage paths): never fails on something that is not a uuid. */
create or replace function public.is_session_member_text(s text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.session_members m where m.session_id::text = s and m.user_id = auth.uid() and not m.removed)
$$;

/** The session's caller: the account playing the caller character (or the opener while no character is known). */
create or replace function public.is_session_caller(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sessions x
    where x.id = s and x.closed_at is null and (
      exists (select 1 from public.session_members m where m.session_id = s and m.user_id = auth.uid() and not m.removed and m.character = x.caller)
      or (x.caller is null and x.opened_by = auth.uid())
    )
  )
$$;

create or replace function public.new_session_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  -- no 0/O/1/I: codes are read aloud and typed
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  code text;
begin
  loop
    code := '';
    for i in 1..7 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
      if i = 4 then code := code || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.session_codes c where c.code = code);
  end loop;
  return code;
end $$;

create or replace function public.open_session(
  p_character text, p_guild text, p_comp text, p_comp_config jsonb, p_drop_slot text, p_drop_key text
) returns table (session_id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_code text := public.new_session_code();
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  insert into public.sessions (id, comp, comp_config, opened_by, opener_character, scope_name, caller, callers, caller_seen_at)
  values (v_id, p_comp, p_comp_config, auth.uid(), p_character, nullif(p_guild, ''), p_character,
          jsonb_build_array(jsonb_build_object('name', p_character, 'dropSlot', p_drop_slot, 'dropKey', p_drop_key)), now());
  insert into public.session_codes values (v_id, v_code);
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), p_character);
  return query select v_id, v_code;
end $$;

create or replace function public.join_session(p_code text, p_character text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_closed timestamptz; v_removed boolean;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select c.session_id, s.closed_at into v_id, v_closed
  from public.session_codes c join public.sessions s on s.id = c.session_id
  where c.code = upper(trim(p_code));
  if v_id is null then raise exception 'código inválido' using errcode = 'P0001', hint = 'bad_code'; end if;
  if v_closed is not null then raise exception 'sessão encerrada' using errcode = 'P0001', hint = 'closed'; end if;
  select m.removed into v_removed from public.session_members m where m.session_id = v_id and m.user_id = auth.uid();
  if v_removed then raise exception 'removido da sessão pelo caller' using errcode = 'P0001', hint = 'removed'; end if;
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), nullif(p_character, ''))
  on conflict (session_id, user_id) do update set character = coalesce(excluded.character, public.session_members.character);
  return v_id;
end $$;

/** Caller only: hand the session over, set sub-callers, defense callers and the comp. */
create or replace function public.update_session_roles(
  p_session uuid, p_caller text, p_callers jsonb, p_defense_callers jsonb, p_comp text, p_comp_config jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_session_caller(p_session) then raise exception 'só o caller muda os papéis' using errcode = '42501'; end if;
  update public.sessions set
    caller = coalesce(p_caller, caller),
    callers = coalesce(p_callers, callers),
    defense_callers = coalesce(p_defense_callers, defense_callers),
    comp = coalesce(p_comp, comp),
    comp_config = coalesce(p_comp_config, comp_config),
    caller_seen_at = now()
  where id = p_session;
end $$;

/** A player changes the slot/key of their own role (the caller only suggests it). */
create or replace function public.set_my_signal(p_session uuid, p_drop_slot text, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_char text;
begin
  select m.character into v_char from public.session_members m where m.session_id = p_session and m.user_id = auth.uid() and not m.removed;
  if v_char is null then raise exception 'not a member' using errcode = '42501'; end if;
  update public.sessions s set
    callers = (select coalesce(jsonb_agg(case when c ->> 'name' = v_char
                 then c || jsonb_build_object('dropSlot', p_drop_slot, 'dropKey', p_key) else c end), '[]'::jsonb)
               from jsonb_array_elements(s.callers) c),
    defense_callers = (select coalesce(jsonb_agg(case when c ->> 'name' = v_char
                 then c || jsonb_build_object('key', p_key) else c end), '[]'::jsonb)
               from jsonb_array_elements(s.defense_callers) c)
  where s.id = p_session;
end $$;

create or replace function public.caller_heartbeat(p_session uuid) returns void
language sql security definer set search_path = '' as $$
  update public.sessions set caller_seen_at = now() where id = p_session and public.is_session_caller(p_session)
$$;

/** A sub-caller takes over when the caller's app has been silent for a minute (crash, disconnect). */
create or replace function public.claim_caller(p_session uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_char text; v_ok boolean;
begin
  select m.character into v_char from public.session_members m where m.session_id = p_session and m.user_id = auth.uid() and not m.removed;
  update public.sessions s set caller = v_char, caller_seen_at = now()
  where s.id = p_session and s.closed_at is null and v_char is not null
    and s.callers @> jsonb_build_array(jsonb_build_object('name', v_char))
    and coalesce(s.caller_seen_at, '-infinity') < now() - interval '60 seconds'
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;

create or replace function public.remove_session_member(p_session uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_session_caller(p_session) then raise exception 'só o caller remove jogadores' using errcode = '42501'; end if;
  update public.session_members set removed = true where session_id = p_session and user_id = p_user and user_id <> auth.uid();
end $$;

/** Caller only: the session's code (to show again after a restart), optionally a new one (leaked link). */
create or replace function public.session_code(p_session uuid, p_renew boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if not public.is_session_caller(p_session) then raise exception 'só o caller vê o código' using errcode = '42501'; end if;
  if p_renew then
    update public.session_codes set code = public.new_session_code() where session_id = p_session returning code into v_code;
  else
    select c.code into v_code from public.session_codes c where c.session_id = p_session;
  end if;
  return v_code;
end $$;

create or replace function public.close_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_session_caller(p_session) then raise exception 'só o caller encerra a sessão' using errcode = '42501'; end if;
  update public.sessions set closed_at = now() where id = p_session;
end $$;

-- --- public battles ---------------------------------------------------------------------------------

/** One fight (server + map + time). Several sessions may have recorded it: one report per session. */
create table public.battles (
  id uuid primary key default gen_random_uuid(),
  server text,
  cluster text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  summary jsonb not null default '{}',
  search text not null default '',
  updated_at timestamptz not null default now()
);
create index battles_recent on public.battles (start_at desc);
create index battles_place on public.battles (server, cluster, start_at);

create table public.battle_sessions (
  battle_id uuid not null references public.battles on delete cascade,
  session_id uuid not null references public.sessions on delete cascade,
  /** Index of this battle inside the session's report (a session may cover several fights). */
  battle_index integer not null,
  primary key (session_id, battle_index)
);
create index battle_sessions_battle on public.battle_sessions (battle_id);

alter table public.battles enable row level security;
alter table public.battle_sessions enable row level security;

-- --- policies ---------------------------------------------------------------------------------------

drop policy if exists "sessions in scope" on public.sessions;
drop policy if exists "members open sessions" on public.sessions;
drop policy if exists "callers update sessions" on public.sessions;
drop policy if exists "reports in scope" on public.reports;
drop policy if exists "upload own recordings" on public.recordings;
drop policy if exists "update own recordings" on public.recordings;

create policy "public sessions" on public.sessions for select to anon, authenticated using (true);
create policy "public reports" on public.reports for select to anon, authenticated using (true);
create policy "public battles" on public.battles for select to anon, authenticated using (true);
create policy "public battle sessions" on public.battle_sessions for select to anon, authenticated using (true);
create policy "members see the session roster" on public.session_members for select to authenticated using (public.is_session_member(session_id));

create policy "members upload recordings" on public.recordings for insert to authenticated
  with check (user_id = auth.uid() and session_id is not null and public.is_session_member(session_id));
create policy "members update own recordings" on public.recordings for update to authenticated
  using (user_id = auth.uid() and session_id is not null and public.is_session_member(session_id))
  with check (user_id = auth.uid() and session_id is not null and public.is_session_member(session_id));
create policy "members read session recordings" on public.recordings for select to authenticated
  using (session_id is not null and public.is_session_member(session_id));

-- storage: recordings/<session_id>/<user_id>/<file>
create policy "members upload session files" on storage.objects for insert to authenticated with check (
  bucket_id = 'recordings' and (storage.foldername(name))[2] = auth.uid()::text
  and public.is_session_member_text((storage.foldername(name))[1])
);
create policy "members replace own session files" on storage.objects for update to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[2] = auth.uid()::text and public.is_session_member_text((storage.foldername(name))[1]))
  with check (bucket_id = 'recordings' and (storage.foldername(name))[2] = auth.uid()::text and public.is_session_member_text((storage.foldername(name))[1]));

-- realtime: presence of a session on the private channel ang:session:<id>
create policy "presence of my sessions" on realtime.messages for select to authenticated using (
  realtime.messages.extension in ('presence', 'broadcast')
  and split_part(realtime.topic(), ':', 2) = 'session'
  and public.is_session_member_text(split_part(realtime.topic(), ':', 3))
);
create policy "track presence in my sessions" on realtime.messages for insert to authenticated with check (
  realtime.messages.extension in ('presence', 'broadcast')
  and split_part(realtime.topic(), ':', 2) = 'session'
  and public.is_session_member_text(split_part(realtime.topic(), ':', 3))
);

-- orphan recordings no longer exist (a recording is always of a session): drop the guild-based attach
create or replace function public.attach_orphan_recordings() returns integer
language sql security definer set search_path = '' as $$ select 0 $$;
