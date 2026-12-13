-- Local-first progress sync. Safe to run more than once.
-- The phone keeps SQLite as the source of truth and merges before it writes.
-- XP and lesson scores never go backwards. SRS rows keep the later updated_at.
-- Apply in the Supabase SQL editor. Turn on Anonymous sign-ins and the Email provider first.

create table if not exists public.progress_profile (
  user_id uuid primary key references auth.users (id) on delete cascade,
  xp_total integer not null default 0,
  hearts integer not null default 5,
  heart_clock bigint,
  streak jsonb,
  daily jsonb,
  daily_lessons jsonb,
  history jsonb not null default '[]'::jsonb,
  errors jsonb not null default '{}'::jsonb,
  badges jsonb not null default '[]'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.progress_lessons (
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  score double precision not null default 0,
  credited boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, slug)
);

create table if not exists public.progress_exams (
  user_id uuid not null references auth.users (id) on delete cascade,
  exam_id text not null,
  best double precision not null default 0,
  passed boolean not null default false,
  attempts integer not null default 0,
  retry_at text,
  updated_at timestamptz not null default now(),
  primary key (user_id, exam_id)
);

create table if not exists public.progress_srs (
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id text not null,
  card jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

alter table public.progress_profile enable row level security;
alter table public.progress_lessons enable row level security;
alter table public.progress_exams enable row level security;
alter table public.progress_srs enable row level security;

revoke all on table public.progress_profile from public, anon;
revoke all on table public.progress_lessons from public, anon;
revoke all on table public.progress_exams from public, anon;
revoke all on table public.progress_srs from public, anon;

grant select, insert, update, delete on table public.progress_profile to authenticated;
grant select, insert, update, delete on table public.progress_lessons to authenticated;
grant select, insert, update, delete on table public.progress_exams to authenticated;
grant select, insert, update, delete on table public.progress_srs to authenticated;

drop policy if exists progress_profile_own on public.progress_profile;
create policy progress_profile_own on public.progress_profile
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists progress_lessons_own on public.progress_lessons;
create policy progress_lessons_own on public.progress_lessons
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists progress_exams_own on public.progress_exams;
create policy progress_exams_own on public.progress_exams
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists progress_srs_own on public.progress_srs;
create policy progress_srs_own on public.progress_srs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.progress_keep_max_xp()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.xp_total < old.xp_total then
      new.xp_total := old.xp_total;
    end if;
    if new.updated_at < old.updated_at then
      new.hearts := old.hearts;
      new.heart_clock := old.heart_clock;
      new.streak := old.streak;
      new.daily := old.daily;
      new.daily_lessons := old.daily_lessons;
      new.history := old.history;
      new.errors := old.errors;
      new.badges := old.badges;
      new.settings := old.settings;
      new.updated_at := old.updated_at;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.progress_keep_best_lesson()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    new.credited := old.credited or new.credited;
    if new.score < old.score then
      new.score := old.score;
      new.updated_at := old.updated_at;
    elsif new.score = old.score and new.updated_at < old.updated_at then
      new.updated_at := old.updated_at;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.progress_keep_best_exam()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.best < old.best then
      new.best := old.best;
      new.retry_at := old.retry_at;
    end if;
    if new.attempts < old.attempts then
      new.attempts := old.attempts;
    end if;
    new.passed := old.passed or new.passed;
    if new.updated_at < old.updated_at and new.best = old.best then
      new.updated_at := old.updated_at;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.progress_keep_newer_srs()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists progress_profile_merge on public.progress_profile;
create trigger progress_profile_merge
  before update on public.progress_profile
  for each row execute function public.progress_keep_max_xp();

drop trigger if exists progress_lessons_merge on public.progress_lessons;
create trigger progress_lessons_merge
  before update on public.progress_lessons
  for each row execute function public.progress_keep_best_lesson();

drop trigger if exists progress_exams_merge on public.progress_exams;
create trigger progress_exams_merge
  before update on public.progress_exams
  for each row execute function public.progress_keep_best_exam();

drop trigger if exists progress_srs_merge on public.progress_srs;
create trigger progress_srs_merge
  before update on public.progress_srs
  for each row execute function public.progress_keep_newer_srs();
