-- Replacing a grown segment (upsert) needs to read the object: members read their session's files.

create policy "members read session files" on storage.objects for select to authenticated using (
  bucket_id = 'recordings' and public.is_session_member_text((storage.foldername(name))[1])
);
