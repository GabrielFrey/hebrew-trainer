-- League XP honesty (App Store readiness, block 4). New definitions only; nothing already counted changes.
--   * XP rows from the phone are checked by what they are: 0 or 5 is a review answer (at most 300 a day,
--     like the old review rule); more is a finished lesson (at most 400 each, 40 a day, and not within
--     30 seconds of another lesson by the phone's clock). This replaces the flat 10 000 a day.
--   * Whatever is cut is written to xp_anomalies for a person to look at (docs/moderation.md).
--   * A progress_profile row created anew cannot start below the XP the server already counted.
--   * Once a phone has sent its own XP rows, the old formulas from lessons, exams and reviews never
--     credit that account again (they used to come back after 14 quiet days).
--   * handle_available and friend_find are rate limited per user; events_current and xp_summary answer
--     registered users only.

-- ---------- Anomaly log ----------

create table if not exists public.xp_anomalies (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  gain_id text not null,
  claimed integer not null,
  given integer not null,
  reason text not null check (reason in ('lesson_cap', 'lessons_per_day', 'too_fast', 'reviews_per_day', 'future')),
  created_at timestamptz not null default now()
);
create index if not exists xp_anomalies_recent on public.xp_anomalies (created_at desc);
alter table public.xp_anomalies enable row level security;
revoke all on table public.xp_anomalies from public, anon, authenticated;

create or replace function public.xp_app_rules()
returns table (review_max int, lesson_max int, lesson_gap interval)
language sql
immutable
set search_path = ''
as $$ select 5, 400, interval '30 seconds' $$;

-- ---------- XP rows from the phone ----------

create or replace function public.xp_from_app()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules record;
  app record;
  d date := public.xp_day();
  earned timestamptz := least(new.earned_at, now());
  given int := new.xp;
  why text;
begin
  select * into rules from public.xp_rules();
  select * into app from public.xp_app_rules();
  if new.earned_at > now() + interval '5 minutes' then
    why := 'future';
  end if;
  if new.xp <= app.review_max then
    given := least(given, greatest(rules.srs_per_day - coalesce((
      select sum(amount) from public.xp_events
      where user_id = new.user_id and day = d and kind = 'app' and weekly and amount <= app.review_max
    ), 0), 0));
    if given < new.xp then
      why := coalesce(why, 'reviews_per_day');
    end if;
  else
    if given > app.lesson_max then
      given := app.lesson_max;
      why := coalesce(why, 'lesson_cap');
    end if;
    if (select count(*) from public.xp_events
        where user_id = new.user_id and day = d and kind = 'app' and weekly and amount > app.review_max) >= rules.lessons_per_day then
      given := 0;
      why := 'lessons_per_day';
    elsif exists (
      select 1 from public.progress_xp p
      where p.user_id = new.user_id and p.gain_id <> new.gain_id and p.xp > app.review_max
        and least(p.earned_at, p.received_at) > earned - app.lesson_gap
        and least(p.earned_at, p.received_at) < earned + app.lesson_gap
    ) then
      given := 0;
      why := 'too_fast';
    end if;
  end if;
  if why is not null then
    insert into public.xp_anomalies (user_id, gain_id, claimed, given, reason) values (new.user_id, new.gain_id, new.xp, given, why);
  end if;
  if given <= 0 then
    return null;
  end if;
  -- Earned in an earlier week and uploaded late: all-time only, not this week's league.
  if public.xp_week(earned) < public.xp_week() then
    insert into public.xp_events (user_id, kind, ref, amount, weekly, day, week_start)
    values (new.user_id, 'app', new.gain_id, given, false, public.xp_day(earned), public.xp_week(earned));
  else
    perform public.xp_award(new.user_id, 'app', new.gain_id, given);
  end if;
  return null;
end;
$$;
revoke all on function public.xp_from_app() from public, anon, authenticated;

-- ---------- The old path stays closed for phones that report their own XP ----------

create or replace function public.xp_by_app(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.progress_xp where user_id = p_user)
$$;
revoke all on function public.xp_by_app(uuid) from public, anon, authenticated;

-- ---------- A recreated progress row keeps the counted XP ----------

create or replace function public.progress_profile_floor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- An upsert of an existing row is handled by the update rule (progress_keep_max_xp).
  if exists (select 1 from public.progress_profile where user_id = new.user_id) then
    return new;
  end if;
  new.xp_total := greatest(new.xp_total, coalesce((select sum(amount) from public.xp_events where user_id = new.user_id), 0)::int);
  return new;
end;
$$;
revoke all on function public.progress_profile_floor() from public, anon, authenticated;

drop trigger if exists progress_profile_floor on public.progress_profile;
create trigger progress_profile_floor
  before insert on public.progress_profile
  for each row execute function public.progress_profile_floor();

-- ---------- Rate limits ----------

create table if not exists public.rpc_hits (
  user_id uuid not null references auth.users (id) on delete cascade,
  fn text not null,
  minute timestamptz not null,
  n integer not null default 1,
  primary key (user_id, fn, minute)
);
alter table public.rpc_hits enable row level security;
revoke all on table public.rpc_hits from public, anon, authenticated;

-- Counts one call in this minute; false once the caller is over the limit.
create or replace function public.rate_take(p_fn text, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  m timestamptz := date_trunc('minute', now());
  used int;
begin
  if me is null then
    return true;
  end if;
  delete from public.rpc_hits where user_id = me and fn = p_fn and minute < m - interval '1 hour';
  insert into public.rpc_hits (user_id, fn, minute) values (me, p_fn, m)
  on conflict (user_id, fn, minute) do update set n = public.rpc_hits.n + 1
  returning n into used;
  return used <= p_limit;
end;
$$;
revoke all on function public.rate_take(text, int) from public, anon, authenticated;

create or replace function public.handle_available(p_handle text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.rate_take('handle_available', 60) then
    raise exception 'handle_slow_down' using errcode = '54000';
  end if;
  return p_handle ~ '^[A-Za-z0-9_]{3,20}$'
    and not public.handle_reserved(p_handle)
    and not public.name_blocked(p_handle)
    and not exists (
      select 1 from public.profiles p
      where lower(p.handle::text) = lower(p_handle) and p.user_id is distinct from auth.uid()
    );
end;
$$;

create or replace function public.friend_find(p_handle text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  them uuid;
begin
  if not public.rate_take('friend_find', 30) then
    raise exception 'friends_slow_down' using errcode = '54000';
  end if;
  them := public.friend_target(me, p_handle);
  if them is null then
    return null;
  end if;
  return public.friend_card(me, them);
end;
$$;

-- ---------- Registered users only ----------

create or replace function public.events_current(p_lang text default 'en')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'title', public.event_text(e.title, p_lang),
    'body', public.event_text(e.body, p_lang),
    'badge', e.badge,
    'starts_at', e.starts_at,
    'ends_at', e.ends_at,
    'goal_xp', e.goal_xp,
    'progress', case when e.starts_at <= now() then least(public.event_progress(auth.uid(), e), e.goal_xp) else 0 end,
    'earned', exists (select 1 from public.user_badges b where b.user_id = auth.uid() and b.event_id = e.id),
    'state', case when e.starts_at > now() then 'upcoming' when e.ends_at <= now() then 'ended' else 'active' end
  ) order by e.starts_at), '[]'::jsonb)
  from public.events e
  where auth.uid() is not null
    and public.is_registered()
    and e.ends_at > now() - interval '3 days'
    and e.starts_at < now() + interval '7 days';
$$;

create or replace function public.xp_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_registered() then jsonb_build_object(
    'total', coalesce(sum(amount), 0),
    'week', coalesce(sum(amount) filter (where weekly and week_start = public.xp_week()), 0),
    'today', coalesce(sum(amount) filter (where weekly and day = public.xp_day()), 0)
  ) else null end
  from public.xp_events where user_id = auth.uid();
$$;
