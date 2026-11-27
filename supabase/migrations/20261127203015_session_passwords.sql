-- Optional passwords per session:
--  - session password: needed to join the session (record) and to see its full report on the site;
--  - caller password: also unlocks the report, and lets the caller delete it.
-- Delete is soft: the session leaves the listing and nobody sees it anymore, but the data stays for
-- future analyses. Passwords are stored only as bcrypt hashes, in a table nobody can read.

create extension if not exists pgcrypto with schema extensions;

create table public.session_secrets (
  session_id uuid primary key references public.sessions on delete cascade,
  join_hash text,
  caller_hash text
);
alter table public.session_secrets enable row level security; -- no policy: only the functions below read it

alter table public.sessions
  add column protected boolean not null default false,
  add column deleted_at timestamptz;

create index sessions_visible on public.sessions (opened_at desc) where deleted_at is null;

create or replace function public.password_ok(p_hash text, p_password text) returns boolean
language sql immutable set search_path = '' as $$
  select p_hash is not null and coalesce(p_password, '') <> '' and extensions.crypt(p_password, p_hash) = p_hash
$$;

create or replace function public.hash_password(p_password text) returns text
language sql volatile set search_path = '' as $$
  select case when coalesce(p_password, '') = '' then null else extensions.crypt(p_password, extensions.gen_salt('bf', 8)) end
$$;

drop function if exists public.open_session(text, text, text, jsonb, text, text);
create or replace function public.open_session(
  p_character text, p_guild text, p_comp text, p_comp_config jsonb, p_drop_slot text, p_drop_key text,
  p_session_password text default null, p_caller_password text default null
) returns table (session_id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_code text := public.new_session_code();
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  insert into public.sessions (id, comp, comp_config, opened_by, opener_character, scope_name, caller, callers, caller_seen_at, protected)
  values (v_id, p_comp, p_comp_config, auth.uid(), p_character, nullif(p_guild, ''), p_character,
          jsonb_build_array(jsonb_build_object('name', p_character, 'dropSlot', p_drop_slot, 'dropKey', p_drop_key)), now(),
          coalesce(p_session_password, '') <> '');
  insert into public.session_codes values (v_id, v_code);
  insert into public.session_secrets values (v_id, public.hash_password(p_session_password), public.hash_password(p_caller_password));
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), p_character);
  return query select v_id, v_code;
end $$;

drop function if exists public.join_session(text, text);
create or replace function public.join_session(p_code text, p_character text, p_password text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_closed timestamptz; v_deleted timestamptz; v_removed boolean; v_hash text; v_member boolean;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select c.session_id, s.closed_at, s.deleted_at, x.join_hash into v_id, v_closed, v_deleted, v_hash
  from public.session_codes c
  join public.sessions s on s.id = c.session_id
  left join public.session_secrets x on x.session_id = s.id
  where c.code = upper(trim(p_code));
  if v_id is null or v_deleted is not null then raise exception 'código inválido' using errcode = 'P0001', hint = 'bad_code'; end if;
  if v_closed is not null then raise exception 'sessão encerrada' using errcode = 'P0001', hint = 'closed'; end if;
  select m.removed, true into v_removed, v_member from public.session_members m where m.session_id = v_id and m.user_id = auth.uid();
  if v_removed then raise exception 'removido da sessão pelo caller' using errcode = 'P0001', hint = 'removed'; end if;
  -- the password is asked once: members who already joined come back without it
  if v_hash is not null and not coalesce(v_member, false) and not public.password_ok(v_hash, p_password) then
    raise exception 'senha da sessão incorreta' using errcode = 'P0001', hint = 'password';
  end if;
  insert into public.session_members (session_id, user_id, character) values (v_id, auth.uid(), nullif(p_character, ''))
  on conflict (session_id, user_id) do update set character = coalesce(excluded.character, public.session_members.character);
  return v_id;
end $$;

/** Report of a protected session, for whoever has its session or caller password. */
create or replace function public.unlock_report(p_session uuid, p_password text) returns table (report jsonb, can_delete boolean)
language plpgsql stable security definer set search_path = '' as $$
declare x public.session_secrets; v_deleted timestamptz; v_caller boolean; v_join boolean;
begin
  select s.deleted_at into v_deleted from public.sessions s where s.id = p_session;
  if not found or v_deleted is not null then return; end if;
  select * into x from public.session_secrets where session_id = p_session;
  v_caller := public.password_ok(x.caller_hash, p_password);
  v_join := public.password_ok(x.join_hash, p_password);
  if not (v_caller or v_join) then raise exception 'senha incorreta' using errcode = 'P0001', hint = 'password'; end if;
  return query select r.report, v_caller from public.reports r where r.session_id = p_session;
end $$;

/** Soft delete: with the caller password (site) or by the session's caller (app). Data is kept. */
create or replace function public.delete_session(p_session uuid, p_caller_password text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.session_secrets;
begin
  select * into x from public.session_secrets where session_id = p_session;
  if not (public.password_ok(x.caller_hash, p_caller_password) or public.is_session_caller(p_session)) then
    raise exception 'senha do caller incorreta' using errcode = 'P0001', hint = 'password';
  end if;
  update public.sessions set deleted_at = now(), closed_at = coalesce(closed_at, now()) where id = p_session;
end $$;

-- visibility: deleted sessions vanish; reports of protected sessions only through unlock_report()
drop policy if exists "public sessions" on public.sessions;
create policy "public sessions" on public.sessions for select to anon, authenticated using (deleted_at is null);

drop policy if exists "public reports" on public.reports;
create policy "public reports" on public.reports for select to anon, authenticated using (
  exists (select 1 from public.sessions s where s.id = reports.session_id and s.deleted_at is null and not s.protected)
);

/** A battle is listed while at least one of its sessions is visible. */
drop policy if exists "public battles" on public.battles;
create policy "public battles" on public.battles for select to anon, authenticated using (
  exists (
    select 1 from public.battle_sessions b join public.sessions s on s.id = b.session_id
    where b.battle_id = battles.id and s.deleted_at is null
  )
);
drop policy if exists "public battle sessions" on public.battle_sessions;
create policy "public battle sessions" on public.battle_sessions for select to anon, authenticated using (
  exists (select 1 from public.sessions s where s.id = battle_sessions.session_id and s.deleted_at is null)
);
