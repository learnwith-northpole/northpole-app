-- Images attached to thread questions. Paste into Supabase → SQL Editor → Run
-- (after 0001_init.sql).
--
-- Private bucket; files live under "<user id>/…", and storage RLS lets each
-- user read, upload and delete only inside their own folder. The app resizes
-- images in the browser first, so the 5 MB cap is a safety net.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('thread-images', 'thread-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "thread images: owner read" on storage.objects
  for select to authenticated
  using (bucket_id = 'thread-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "thread images: owner upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'thread-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "thread images: owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'thread-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
