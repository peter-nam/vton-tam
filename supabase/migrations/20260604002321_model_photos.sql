-- Rights/consent attestation captured when a model photo is uploaded.
alter table public.profiles
  add column model_photo_consent_at timestamptz,
  add column model_photo_consent_version text;

-- Private bucket for user model photos, keyed by {user_id}/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'model-photos',
  'model-photos',
  false,
  10485760, -- 10 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- storage.objects already has RLS enabled by Supabase; scope this bucket so a
-- user can only touch objects whose first path segment is their own user id.
create policy "Model photos: owner can read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'model-photos'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "Model photos: owner can insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'model-photos'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "Model photos: owner can update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'model-photos'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'model-photos'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "Model photos: owner can delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'model-photos'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );
