-- presence_beat (live sessions of apps up to 0.8.x) inserted one row per caller-chosen client_id with no
-- cap and nothing ever deletes them, so one account could grow the table without bound. A new client is
-- refused past 4 per user in a session or 50 per user in a day (real use: 1 per user per session).
create or replace function public.presence_beat(p_session uuid, p_client text, p_presence jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_session_member(p_session) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if not exists (select 1 from public.session_presence p where p.session_id = p_session and p.client_id = p_client)
     and ((select count(*) from public.session_presence p where p.session_id = p_session and p.user_id = auth.uid()) >= 4
       or (select count(*) from public.session_presence p where p.user_id = auth.uid() and p.updated_at > now() - interval '1 day') >= 50) then
    raise exception 'too_many_clients' using errcode = '54000';
  end if;
  insert into public.session_presence (session_id, client_id, user_id, presence, updated_at)
  values (p_session, p_client, auth.uid(), p_presence, now())
  on conflict (session_id, client_id) do update
    set presence = excluded.presence, updated_at = now()
    where public.session_presence.user_id = auth.uid();
end $$;
