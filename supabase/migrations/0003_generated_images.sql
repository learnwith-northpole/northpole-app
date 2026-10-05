-- AI images generated with @polaroid in threads. Paste into Supabase → SQL Editor → Run
-- (after 0002_thread_images.sql).
--
-- One row per generated image. The app counts today's rows to enforce the
-- per-account daily limit; the image file itself lives in the private
-- "thread-images" bucket under the user's folder.

create table public.generated_images (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id   text references public.courses (id) on delete set null,
  path        text not null,
  prompt      text not null,
  created_at  timestamptz not null default now()
);
create index generated_images_user_day_idx on public.generated_images (user_id, created_at);

alter table public.generated_images enable row level security;

-- Users can see and record their own generations, but never edit or delete
-- them - otherwise the daily limit could be reset from the browser.
create policy "owner read" on public.generated_images
  for select to authenticated using (user_id = (select auth.uid()));
create policy "owner insert" on public.generated_images
  for insert to authenticated with check (user_id = (select auth.uid()));
