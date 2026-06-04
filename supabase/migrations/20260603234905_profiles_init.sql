-- One profile row per auth user. `id` mirrors auth.users.id.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  model_photo_path text,
  credits_balance integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Owner-only access. auth.uid() is wrapped in a subquery so Postgres evaluates
-- it once per statement instead of once per row.
create policy "Profiles are viewable by owner"
  on public.profiles for select
  using ((select auth.uid()) = id);

create policy "Profiles are updatable by owner"
  on public.profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Create the profile row when a new auth user is inserted. SECURITY DEFINER so
-- the insert bypasses RLS; empty search_path prevents schema hijacking, so every
-- referenced object must be schema-qualified.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
