-- Social stage 1: public profile (nickname, name, avatar, languages) and account deletion.
-- Profiles need a registered account (email or Apple). Anonymous users keep syncing progress as before.
-- Nobody reads another user's row directly: friends and leagues get a few fields through functions in later stages.

create extension if not exists citext with schema extensions;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  handle extensions.citext not null unique,
  display_name text not null default '',
  avatar text not null default 'biti',
  ui_lang text not null default 'en',
  course_id text not null default 'he-en',
  -- Written by the server only (league stage). Clients have no column grant for it.
  league_tier smallint not null default 1,
  time_zone text not null default 'Asia/Jerusalem',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_handle_format check (handle::text ~ '^[A-Za-z0-9_]{3,20}$'),
  constraint profiles_name_length check (char_length(display_name) <= 40),
  constraint profiles_avatar_format check (avatar ~ '^[a-z0-9_-]{1,24}$'),
  constraint profiles_ui_lang check (ui_lang in ('en', 'ru', 'he', 'uk', 'es', 'fr')),
  constraint profiles_course check (course_id ~ '^he-[a-z]{2}$'),
  constraint profiles_tier check (league_tier between 1 and 8)
);

alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant insert (user_id, handle, display_name, avatar, ui_lang, course_id, time_zone) on table public.profiles to authenticated;
grant update (handle, display_name, avatar, ui_lang, course_id, time_zone) on table public.profiles to authenticated;

-- A registered (not anonymous) user reads and writes only their own row.
create or replace function public.is_registered()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false and auth.uid() is not null;
$$;

drop policy if exists profiles_own_select on public.profiles;
create policy profiles_own_select on public.profiles
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists profiles_own_insert on public.profiles;
create policy profiles_own_insert on public.profiles
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_registered());

drop policy if exists profiles_own_update on public.profiles;
create policy profiles_own_update on public.profiles
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_registered());

-- Handles that would read as the app or staff.
create or replace function public.handle_reserved(p_handle text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(p_handle) = any (array['biti', 'admin', 'administrator', 'support', 'help', 'staff', 'moderator', 'system', 'root', 'official', 'ivrit']);
$$;

create or replace function public.profiles_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.handle_reserved(new.handle::text) and (tg_op = 'INSERT' or new.handle is distinct from old.handle) then
    raise exception 'handle_reserved' using errcode = '23514';
  end if;
  -- An unknown zone raises here instead of breaking the weekly league close later.
  perform now() at time zone new.time_zone;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_before_write on public.profiles;
create trigger profiles_before_write
  before insert or update on public.profiles
  for each row execute function public.profiles_before_write();

-- Tells whether a nickname can be taken. Reveals nothing but that.
create or replace function public.handle_available(p_handle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_handle ~ '^[A-Za-z0-9_]{3,20}$'
    and not public.handle_reserved(p_handle)
    and not exists (
      select 1 from public.profiles p
      where lower(p.handle::text) = lower(p_handle) and p.user_id is distinct from auth.uid()
    );
$$;

revoke all on function public.handle_available(text) from public, anon;
grant execute on function public.handle_available(text) to authenticated;

-- App Store: the account can be deleted from inside the app. Every table keyed on auth.users cascades.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  delete from auth.users where id = me;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
