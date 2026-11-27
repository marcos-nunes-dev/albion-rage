-- The app re-saves a fight's segment as it grows (end of each combat, exit): the uploader replaces its
-- own file and updates its row, and the report is regenerated from the newest data.

create policy "replace own recordings" on storage.objects for update to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[3] = auth.uid()::text and public.is_guild_member((storage.foldername(name))[1]))
  with check (bucket_id = 'recordings' and (storage.foldername(name))[3] = auth.uid()::text and public.is_guild_member((storage.foldername(name))[1]));

create policy "update own recordings" on public.recordings for update to authenticated
  using (user_id = auth.uid() and public.is_guild_member(guild_slug))
  with check (user_id = auth.uid() and public.is_guild_member(guild_slug));
