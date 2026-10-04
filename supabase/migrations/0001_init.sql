-- NorthPole schema (spec §9.10). Paste into Supabase → SQL Editor → Run.
--
-- Every table is owned by a user (user_id defaults to the caller's auth.uid())
-- and protected by row-level security, so each account can only ever see and
-- change its own rows - even if the app has a bug.

-- A course document: topics → scopes → threads, as in lib/types.ts.
-- `version` gives optimistic concurrency: writes must match the version they read.
create table public.courses (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data        jsonb not null,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index courses_user_idx on public.courses (user_id);

-- Recall cards (spec §5.6). `due` is a column so the review queue is one indexed query.
create table public.recall_cards (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id   text not null references public.courses (id) on delete cascade,
  due         timestamptz not null,
  data        jsonb not null
);
create index recall_cards_user_due_idx on public.recall_cards (user_id, due);
create index recall_cards_course_idx on public.recall_cards (course_id);

-- Connections: a cross-topic thread linked to both topics (spec §5.4).
create table public.connections (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id   text not null references public.courses (id) on delete cascade,
  data        jsonb not null
);
create index connections_course_idx on public.connections (course_id);

-- Topic embeddings for routing (spec §5.1). Kept out of the course document so
-- the large vectors are only loaded when a question is routed.
create table public.topic_embeddings (
  course_id   text not null references public.courses (id) on delete cascade,
  topic_id    text not null,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  embedding   real[] not null,
  updated_at  timestamptz not null default now(),
  primary key (course_id, topic_id)
);

-- Row-level security: owner-only access on every table.
alter table public.courses          enable row level security;
alter table public.recall_cards     enable row level security;
alter table public.connections      enable row level security;
alter table public.topic_embeddings enable row level security;

create policy "owner access" on public.courses
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner access" on public.recall_cards
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner access" on public.connections
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner access" on public.topic_embeddings
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
