-- Eagles Point Camp admin dashboard: run this ONCE in Supabase -> SQL Editor -> New query -> Run.
-- BEFORE running: change eaglespointcamp@gmail.com (last section) to the owner's login email.

-- ---------- 1. Who is an admin ----------
create table if not exists public.admin_users (email text primary key);
alter table public.admin_users enable row level security;   -- no policies = nobody can read/write it from the website

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users
                 where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------- 2. Events ----------
create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 150),
  description text check (char_length(description) <= 4000),
  poster_path text,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  prizes      text check (char_length(prizes) <= 1000),
  giveaways   text check (char_length(giveaways) <= 1000),
  ticket_info text check (char_length(ticket_info) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint events_end_after_start check (ends_at >= starts_at)
);
create index if not exists events_ends_at_idx on public.events (ends_at);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists events_touch on public.events;
create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();

-- ---------- 3. Gallery ----------
create table if not exists public.gallery_images (
  id         uuid primary key default gen_random_uuid(),
  path       text not null,
  thumb_path text not null,
  caption    text check (char_length(caption) <= 200),
  category   text not null default 'grounds'
             check (category in ('accommodation','grounds','landscapes','dining','experiences')),
  width      int,
  height     int,
  created_at timestamptz not null default now()
);

-- ---------- 4. Row Level Security: everyone can READ, only admins can WRITE ----------
alter table public.events         enable row level security;
alter table public.gallery_images enable row level security;

drop policy if exists "events public read"   on public.events;
drop policy if exists "events admin insert"  on public.events;
drop policy if exists "events admin update"  on public.events;
drop policy if exists "events admin delete"  on public.events;
create policy "events public read"  on public.events for select to anon, authenticated using (true);
create policy "events admin insert" on public.events for insert to authenticated with check (public.is_admin());
create policy "events admin update" on public.events for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "events admin delete" on public.events for delete to authenticated using (public.is_admin());

drop policy if exists "gallery public read"  on public.gallery_images;
drop policy if exists "gallery admin insert" on public.gallery_images;
drop policy if exists "gallery admin update" on public.gallery_images;
drop policy if exists "gallery admin delete" on public.gallery_images;
create policy "gallery public read"  on public.gallery_images for select to anon, authenticated using (true);
create policy "gallery admin insert" on public.gallery_images for insert to authenticated with check (public.is_admin());
create policy "gallery admin update" on public.gallery_images for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "gallery admin delete" on public.gallery_images for delete to authenticated using (public.is_admin());

-- ---------- 5. Image storage (public buckets, 5 MB, images only) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('gallery',       'gallery',       true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('event-posters', 'event-posters', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "epc admin select" on storage.objects;
drop policy if exists "epc admin insert" on storage.objects;
drop policy if exists "epc admin update" on storage.objects;
drop policy if exists "epc admin delete" on storage.objects;
create policy "epc admin select" on storage.objects for select to authenticated
  using (bucket_id in ('gallery','event-posters') and public.is_admin());
create policy "epc admin insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('gallery','event-posters') and public.is_admin());
create policy "epc admin update" on storage.objects for update to authenticated
  using (bucket_id in ('gallery','event-posters') and public.is_admin());
create policy "epc admin delete" on storage.objects for delete to authenticated
  using (bucket_id in ('gallery','event-posters') and public.is_admin());

-- ---------- 6. Make the owner an admin (EDIT THE EMAIL) ----------
insert into public.admin_users (email) values ('eaglespointcamp@gmail.com') on conflict do nothing;

-- ---------- 7. Table permissions (newer Supabase projects need these) ----------
grant usage on schema public to anon, authenticated;
grant select on public.events, public.gallery_images to anon, authenticated;
grant insert, update, delete on public.events, public.gallery_images to authenticated;
