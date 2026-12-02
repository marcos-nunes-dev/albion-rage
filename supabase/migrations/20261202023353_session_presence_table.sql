-- Who is recording in a session, kept in a table instead of Realtime presence. Realtime presence sends
-- every update of every recorder to every member (n² messages) and holds one connection per app: the
-- plans cap that at 200-10,000 connections and 20-1,000 presence messages a second, far below dozens of
-- fights of 40-100 recorders. Here each app writes its own row now and then, and only those who show
-- the list (the caller, the sub-callers) read it every few seconds.

create table if not exists public.session_presence (
  session_id uuid not null references public.sessions(id),
  client_id text not null check (length(client_id) between 1 and 64),
  user_id uuid not null,
  presence jsonb not null check (pg_column_size(presence) < 16384),
  updated_at timestamptz not null default now(),
  primary key (session_id, client_id)
);
alter table public.session_presence enable row level security;
-- no policy: only the functions below read and write it

-- my row, as a member of the session
create or replace function public.presence_beat(p_session uuid, p_client text, p_presence jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_session_member(p_session) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  insert into public.session_presence (session_id, client_id, user_id, presence, updated_at)
  values (p_session, p_client, auth.uid(), p_presence, now())
  on conflict (session_id, client_id) do update
    set presence = excluded.presence, updated_at = now()
    where public.session_presence.user_id = auth.uid();
end $$;
revoke all on function public.presence_beat(uuid, text, jsonb) from public, anon;
grant execute on function public.presence_beat(uuid, text, jsonb) to authenticated;

-- everyone heard from lately (a row older than p_fresh is an app that went away); updatedAt = the server's clock
create or replace function public.presence_list(p_session uuid, p_fresh interval default '30 seconds') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_session_member(p_session) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(p.presence || jsonb_build_object('clientId', p.client_id, 'updatedAt', (extract(epoch from p.updated_at) * 1000)::bigint))
    from public.session_presence p
    where p.session_id = p_session and p.updated_at > now() - least(p_fresh, interval '5 minutes')
  ), '[]'::jsonb);
end $$;
revoke all on function public.presence_list(uuid, interval) from public, anon;
grant execute on function public.presence_list(uuid, interval) to authenticated;

notify pgrst, 'reload schema';
