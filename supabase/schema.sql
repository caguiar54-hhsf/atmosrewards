-- Run this once in the Supabase SQL editor for your project.

create table if not exists kv_store (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value text not null,
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);

alter table kv_store enable row level security;

-- Each signed-in user can only see and change their own rows.
create policy "individual read" on kv_store
  for select using (auth.uid() = user_id);

create policy "individual insert" on kv_store
  for insert with check (auth.uid() = user_id);

create policy "individual update" on kv_store
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "individual delete" on kv_store
  for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Profile photos: a public "avatars" bucket, one folder per user (named after
-- their user id), so anyone can view a photo but only its owner can upload,
-- replace, or delete it.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "avatar images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "users can upload their own avatar"
  on storage.objects for insert
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "users can update their own avatar"
  on storage.objects for update
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "users can delete their own avatar"
  on storage.objects for delete
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);


-- ---------------------------------------------------------------------------
-- Receipts: a private bucket, one folder per user. Only the owner can see,
-- add or delete what's in theirs.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'application/pdf'])
on conflict (id) do nothing;

create policy "own receipts read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own receipts add" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own receipts delete" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);


-- ---------------------------------------------------------------------------
-- Delete my account: removes the signed-in person's own login. Their kv_store
-- rows go with it. It takes no input, so it can't be pointed at anyone else.
-- The app removes their receipt files first.
-- ---------------------------------------------------------------------------

create or replace function public.delete_my_account() returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = (select auth.uid());
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
