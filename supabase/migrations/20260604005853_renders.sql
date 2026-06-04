-- Cached try-on renders. One row per (model photo + ordered item set + seed).
-- A new row means one real fal render happened; cache hits reuse an existing row.
create table public.renders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  model_photo_path text not null,
  item_set_hash text not null,
  seed integer not null,
  image_path text not null,
  created_at timestamptz not null default now(),
  unique (user_id, model_photo_path, item_set_hash, seed)
);

create index renders_user_created_idx on public.renders (user_id, created_at desc);

alter table public.renders enable row level security;

create policy "Renders: owner can read"
  on public.renders for select
  using ((select auth.uid()) = user_id);

create policy "Renders: owner can insert"
  on public.renders for insert
  with check ((select auth.uid()) = user_id);

create policy "Renders: owner can delete"
  on public.renders for delete
  using ((select auth.uid()) = user_id);

-- Private bucket for stored renders, keyed by {user_id}/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'renders',
  'renders',
  false,
  10485760, -- 10 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "Renders bucket: owner can read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'renders'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "Renders bucket: owner can insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'renders'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "Renders bucket: owner can delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'renders'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );
