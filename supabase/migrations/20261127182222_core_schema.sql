-- One server for every guild. Identity = Discord login + the in-game character the app sees in the
-- game traffic. Isolation between guilds is enforced here (RLS, private realtime channels, storage),
-- never by the app. Slugs must match packages/session/src/rules.ts (slug()).

create extension if not exists unaccent with schema extensions;

create or replace function public.slug(name text) returns text
language sql immutable as $$
  select trim(both '-' from regexp_replace(lower(extensions.unaccent(coalesce(name, ''))), '[^a-z0-9]+', '-', 'g'))
$$;

-- --- people -------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  discord_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, discord_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'user_name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.guilds (
  slug text primary key,
  name text not null,
  alliance_slug text,
  alliance_name text,
  created_at timestamptz not null default now()
);

create table public.guild_members (
  guild_slug text not null references public.guilds on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null default 'member' check (role in ('admin', 'officer', 'member')),
  status text not null default 'active' check (status in ('active', 'blocked')),
  joined_at timestamptz not null default now(),
  primary key (guild_slug, user_id)
);
create index guild_members_user on public.guild_members (user_id);

create table public.characters (
  name text primary key,
  user_id uuid not null references auth.users on delete cascade,
  guild_slug text references public.guilds on delete set null,
  alliance_slug text,
  last_seen timestamptz not null default now()
);
create index characters_user on public.characters (user_id);

-- --- membership helpers (security definer: usable inside policies without recursion) ---------------

create or replace function public.is_guild_member(g text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.guild_members m
    where m.guild_slug = g and m.user_id = auth.uid() and m.status = 'active'
  )
$$;

create or replace function public.is_alliance_member(a text) returns boolean
language sql stable security definer set search_path = '' as $$
  select a is not null and a <> '' and exists (
    select 1 from public.guild_members m join public.guilds g on g.slug = m.guild_slug
    where g.alliance_slug = a and m.user_id = auth.uid() and m.status = 'active'
  )
$$;

create or replace function public.guild_role(g text) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.guild_members m
  where m.guild_slug = g and m.user_id = auth.uid() and m.status = 'active'
$$;

create or replace function public.in_scope(kind text, scope_slug text) returns boolean
language sql stable as $$
  select case kind when 'guild' then public.is_guild_member(scope_slug)
                   when 'alliance' then public.is_alliance_member(scope_slug)
                   else false end
$$;

/**
 * Called by the app when it sees the player's character in the game (Join): links the character to
 * the signed-in account and makes them a member of the character's guild. The first member of a
 * guild becomes its admin. A character already linked to another account is refused (an admin of
 * that guild can release it by deleting the link).
 */
create or replace function public.claim_character(p_name text, p_guild text, p_alliance text)
returns table (guild_slug text, guild_name text, alliance_slug text, role text, status text)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_guild text := public.slug(p_guild);
  v_alliance text := nullif(public.slug(p_alliance), '');
  v_owner uuid;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'character name required'; end if;

  select c.user_id into v_owner from public.characters c where c.name = p_name;
  if v_owner is not null and v_owner <> v_user then
    raise exception 'character % is linked to another account', p_name using errcode = 'P0001', hint = 'character_owned';
  end if;

  if v_guild <> '' then
    insert into public.guilds as g (slug, name, alliance_slug, alliance_name)
    values (v_guild, p_guild, v_alliance, nullif(p_alliance, ''))
    on conflict (slug) do update set name = excluded.name, alliance_slug = excluded.alliance_slug, alliance_name = excluded.alliance_name;

    insert into public.guild_members (guild_slug, user_id, role)
    values (
      v_guild, v_user,
      case when exists (select 1 from public.guild_members m where m.guild_slug = v_guild) then 'member' else 'admin' end
    )
    on conflict on constraint guild_members_pkey do nothing;
  end if;

  insert into public.characters as c (name, user_id, guild_slug, alliance_slug, last_seen)
  values (p_name, v_user, nullif(v_guild, ''), v_alliance, now())
  on conflict (name) do update set guild_slug = excluded.guild_slug, alliance_slug = excluded.alliance_slug, last_seen = now();

  return query
    select g.slug, g.name, g.alliance_slug, m.role, m.status
    from public.guilds g join public.guild_members m on m.guild_slug = g.slug and m.user_id = v_user
    where g.slug = v_guild;
end $$;

-- --- sessions, recordings, reports ---------------------------------------------------------------

create table public.sessions (
  id uuid primary key,
  scope_kind text not null check (scope_kind in ('guild', 'alliance')),
  scope_slug text not null,
  scope_name text not null,
  comp text not null,
  opened_by uuid not null default auth.uid() references auth.users,
  opener_character text not null,
  opener_guild_slug text not null,
  callers jsonb not null default '[]',
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create index sessions_scope on public.sessions (scope_kind, scope_slug, opened_at desc);

create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.sessions on delete set null,
  user_id uuid not null default auth.uid() references auth.users,
  character text not null,
  guild_slug text not null,
  server text,
  cluster text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  storage_path text not null unique,
  meta jsonb not null default '{}',
  uploaded_at timestamptz not null default now()
);
create index recordings_session on public.recordings (session_id);
create index recordings_guild_time on public.recordings (guild_slug, start_at);

create table public.reports (
  session_id uuid primary key references public.sessions on delete cascade,
  report jsonb,
  corrections jsonb,
  recordings integer not null default 0,
  generated_at timestamptz,
  corrections_at timestamptz,
  error text
);

-- --- app versions (update check) -----------------------------------------------------------------

create table public.app_versions (
  channel text primary key default 'stable',
  latest text not null,
  /** Below this the app refuses to record (protocol changed: recordings would be garbage). */
  minimum text not null,
  notes text not null default '',
  download_url text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.app_versions (channel, latest, minimum) values ('stable', '0.1.0', '0.1.0');

-- --- row level security --------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.guilds enable row level security;
alter table public.guild_members enable row level security;
alter table public.characters enable row level security;
alter table public.sessions enable row level security;
alter table public.recordings enable row level security;
alter table public.reports enable row level security;
alter table public.app_versions enable row level security;

create policy "own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profiles of my guilds" on public.profiles for select to authenticated using (
  exists (select 1 from public.guild_members m where m.user_id = profiles.id and public.is_guild_member(m.guild_slug))
);

create policy "my guilds" on public.guilds for select to authenticated using (public.is_guild_member(slug) or public.is_alliance_member(alliance_slug));

create policy "members of my guilds" on public.guild_members for select to authenticated
  using (user_id = auth.uid() or public.is_guild_member(guild_slug));
create policy "admins manage members" on public.guild_members for update to authenticated
  using (public.guild_role(guild_slug) = 'admin' and user_id <> auth.uid())
  with check (public.guild_role(guild_slug) = 'admin');
create policy "officers block members" on public.guild_members for update to authenticated
  using (public.guild_role(guild_slug) = 'officer' and role = 'member')
  with check (public.guild_role(guild_slug) = 'officer' and role = 'member');

create policy "characters of my guilds" on public.characters for select to authenticated
  using (user_id = auth.uid() or public.is_guild_member(guild_slug));
create policy "admins release characters" on public.characters for delete to authenticated
  using (user_id = auth.uid() or public.guild_role(guild_slug) = 'admin');

create policy "sessions in scope" on public.sessions for select to authenticated using (public.in_scope(scope_kind, scope_slug));
create policy "members open sessions" on public.sessions for insert to authenticated
  with check (opened_by = auth.uid() and public.in_scope(scope_kind, scope_slug) and public.is_guild_member(opener_guild_slug));
create policy "callers update sessions" on public.sessions for update to authenticated
  using (public.in_scope(scope_kind, scope_slug) and (
    opened_by = auth.uid()
    or exists (select 1 from public.characters c where c.user_id = auth.uid() and callers @> jsonb_build_array(jsonb_build_object('name', c.name)))
  ))
  with check (public.in_scope(scope_kind, scope_slug));

create policy "recordings of my guilds" on public.recordings for select to authenticated using (
  public.is_guild_member(guild_slug)
  or exists (select 1 from public.sessions s where s.id = recordings.session_id and public.in_scope(s.scope_kind, s.scope_slug))
);
create policy "upload own recordings" on public.recordings for insert to authenticated
  with check (user_id = auth.uid() and public.is_guild_member(guild_slug)
    and exists (select 1 from public.characters c where c.name = character and c.user_id = auth.uid()));

create policy "reports in scope" on public.reports for select to authenticated using (
  exists (select 1 from public.sessions s where s.id = reports.session_id and public.in_scope(s.scope_kind, s.scope_slug))
);

create policy "anyone reads versions" on public.app_versions for select to anon, authenticated using (true);

/** Corrections from the site: only the session's callers, opener, and officers/admins of the opener's guild. */
create or replace function public.save_corrections(p_session uuid, p_corrections jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sessions;
begin
  select * into s from public.sessions where id = p_session;
  if s.id is null or not public.in_scope(s.scope_kind, s.scope_slug) then raise exception 'not allowed'; end if;
  if not (
    s.opened_by = auth.uid()
    or public.guild_role(s.opener_guild_slug) in ('admin', 'officer')
    or exists (select 1 from public.characters c where c.user_id = auth.uid() and s.callers @> jsonb_build_array(jsonb_build_object('name', c.name)))
  ) then raise exception 'only callers, officers and admins correct a report'; end if;
  insert into public.reports (session_id, corrections, corrections_at) values (p_session, p_corrections, now())
  on conflict (session_id) do update set corrections = excluded.corrections, corrections_at = now();
end $$;

-- --- storage ----------------------------------------------------------------------------------------
-- recordings/<guild_slug>/<session_id or "avulso">/<user_id>/<file>.ndjson.gz
-- releases/ (public): installer, latest.yml, blockmap

insert into storage.buckets (id, name, public) values ('recordings', 'recordings', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('releases', 'releases', true) on conflict (id) do nothing;

create policy "upload own recordings" on storage.objects for insert to authenticated with check (
  bucket_id = 'recordings'
  and (storage.foldername(name))[3] = auth.uid()::text
  and public.is_guild_member((storage.foldername(name))[1])
);
create policy "read recordings of my guilds" on storage.objects for select to authenticated using (
  bucket_id = 'recordings' and public.is_guild_member((storage.foldername(name))[1])
);

-- --- realtime: private presence channels ang:guild:<slug> / ang:alliance:<slug> ----------------------

create policy "presence of my guild or alliance" on realtime.messages for select to authenticated using (
  realtime.messages.extension in ('presence', 'broadcast') and (
    (split_part(realtime.topic(), ':', 2) = 'guild' and public.is_guild_member(split_part(realtime.topic(), ':', 3)))
    or (split_part(realtime.topic(), ':', 2) = 'alliance' and public.is_alliance_member(split_part(realtime.topic(), ':', 3)))
  )
);
create policy "track presence in my guild or alliance" on realtime.messages for insert to authenticated with check (
  realtime.messages.extension in ('presence', 'broadcast') and (
    (split_part(realtime.topic(), ':', 2) = 'guild' and public.is_guild_member(split_part(realtime.topic(), ':', 3)))
    or (split_part(realtime.topic(), ':', 2) = 'alliance' and public.is_alliance_member(split_part(realtime.topic(), ':', 3)))
  )
);
