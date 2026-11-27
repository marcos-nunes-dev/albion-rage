-- 1. Recording files live at recordings/<guild_slug>/<user_id>/<file>: the session is a column, not part
--    of the path, so a file uploaded before its player joined the session is the same file afterwards.
-- 2. Functions used by the server-side analyzer (apps/worker, service role only).

drop policy if exists "upload own recordings" on storage.objects;
drop policy if exists "read recordings of my guilds" on storage.objects;
drop policy if exists "replace own recordings" on storage.objects;

create policy "upload own recordings" on storage.objects for insert to authenticated with check (
  bucket_id = 'recordings'
  and (storage.foldername(name))[2] = auth.uid()::text
  and public.is_guild_member((storage.foldername(name))[1])
);
create policy "replace own recordings" on storage.objects for update to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[2] = auth.uid()::text and public.is_guild_member((storage.foldername(name))[1]))
  with check (bucket_id = 'recordings' and (storage.foldername(name))[2] = auth.uid()::text and public.is_guild_member((storage.foldername(name))[1]));
create policy "read recordings of my guilds" on storage.objects for select to authenticated using (
  bucket_id = 'recordings' and public.is_guild_member((storage.foldername(name))[1])
);

/**
 * Recordings uploaded without a session (the player recorded before the caller opened one, or never
 * joined) are attached to a session of their guild (or its alliance) running at that time.
 */
create or replace function public.attach_orphan_recordings() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with candidates as (
    select distinct on (r.id) r.id as recording_id, s.id as session_id
    from public.recordings r
    join public.guilds g on g.slug = r.guild_slug
    join public.sessions s on (
      (s.scope_kind = 'guild' and s.scope_slug = r.guild_slug)
      or (s.scope_kind = 'alliance' and s.scope_slug = g.alliance_slug)
    )
    where r.session_id is null
      and r.start_at <= coalesce(s.closed_at, now()) + interval '10 minutes'
      and r.end_at >= s.opened_at - interval '10 minutes'
    order by r.id, abs(extract(epoch from (r.start_at - s.opened_at)))
  )
  update public.recordings r set session_id = c.session_id from candidates c where r.id = c.recording_id;
  get diagnostics n = row_count;
  return n;
end $$;

/** Sessions whose report is missing or older than their newest recording or correction. */
create or replace function public.sessions_to_analyze() returns table (session_id uuid)
language sql stable security definer set search_path = '' as $$
  select s.id
  from public.sessions s
  join public.recordings r on r.session_id = s.id
  left join public.reports p on p.session_id = s.id
  group by s.id, p.generated_at, p.corrections_at
  having p.generated_at is null
      or max(r.uploaded_at) > p.generated_at
      or coalesce(p.corrections_at, '-infinity') > p.generated_at
$$;

revoke all on function public.attach_orphan_recordings() from public, anon, authenticated;
revoke all on function public.sessions_to_analyze() from public, anon, authenticated;
grant execute on function public.attach_orphan_recordings() to service_role;
grant execute on function public.sessions_to_analyze() to service_role;
