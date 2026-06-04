-- Saved garment items, reusable across outfits. One row per saved product image.
create table public.wardrobe_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null check (category in ('top', 'bottom', 'outerwear')),
  image_path text not null,
  source_url text,
  affiliate_url text,
  store text,
  product_name text,
  price numeric(10, 2),
  currency text,
  colorway text,
  size text,
  created_at timestamptz not null default now()
);

create index wardrobe_items_user_created_idx
  on public.wardrobe_items (user_id, created_at desc);

alter table public.wardrobe_items enable row level security;

create policy "Wardrobe items: owner can read"
  on public.wardrobe_items for select
  using ((select auth.uid()) = user_id);

create policy "Wardrobe items: owner can insert"
  on public.wardrobe_items for insert
  with check ((select auth.uid()) = user_id);

create policy "Wardrobe items: owner can update"
  on public.wardrobe_items for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Wardrobe items: owner can delete"
  on public.wardrobe_items for delete
  using ((select auth.uid()) = user_id);

-- Private bucket for copied garment images, keyed by {user_id}/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-images',
  'item-images',
  false,
  10485760, -- 10 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do nothing;

create policy "Item images: owner can read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'item-images'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "Item images: owner can insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'item-images'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "Item images: owner can update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'item-images'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'item-images'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "Item images: owner can delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'item-images'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );
