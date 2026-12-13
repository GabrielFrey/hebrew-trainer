-- The league counts exactly the XP the app shows. The phone uploads one row each time it gives XP
-- (a finished lesson, a review answer; 0 is a row too) and the server adds that amount, once per row.
-- While a learner's phone sends these rows, the formulas built from the progress rows stay silent.
-- Phones with an older build send nothing and keep the old rules.
-- The amount now comes from the phone, so it is bounded: 2000 per row, 10000 a day.

create table public.progress_xp (
  user_id uuid not null references auth.users (id) on delete cascade,
  gain_id text not null check (length(gain_id) <= 80),
  xp integer not null check (xp between 0 and 2000),
  earned_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  primary key (user_id, gain_id)
);
create index progress_xp_recent on public.progress_xp (user_id, received_at desc);

alter table public.progress_xp enable row level security;
revoke all on table public.progress_xp from public, anon, authenticated;
grant select on table public.progress_xp to authenticated;
grant insert (user_id, gain_id, xp, earned_at) on table public.progress_xp to authenticated;
create policy progress_xp_own_read on public.progress_xp for select to authenticated using (user_id = auth.uid());
create policy progress_xp_own_add on public.progress_xp for insert to authenticated with check (user_id = auth.uid());

-- Does this learner's phone report its own XP (a row in the last 14 days)?
create or replace function public.xp_by_app(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.progress_xp where user_id = p_user and received_at > now() - interval '14 days')
$$;
revoke all on function public.xp_by_app(uuid) from public, anon, authenticated;

alter table public.xp_events drop constraint xp_events_kind;
alter table public.xp_events add constraint xp_events_kind check (kind in ('lesson', 'exam', 'srs', 'app'));

create or replace function public.xp_from_app()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  given int;
begin
  given := least(new.xp, greatest(10000 - coalesce((
    select sum(amount) from public.xp_events
    where user_id = new.user_id and day = public.xp_day() and kind = 'app' and weekly
  ), 0), 0))::int;
  if given <= 0 then
    return null;
  end if;
  -- Earned in an earlier week and uploaded late: all-time only, not this week's league.
  if public.xp_week(new.earned_at) < public.xp_week() then
    insert into public.xp_events (user_id, kind, ref, amount, weekly, day, week_start)
    values (new.user_id, 'app', new.gain_id, given, false, public.xp_day(new.earned_at), public.xp_week(new.earned_at));
  else
    perform public.xp_award(new.user_id, 'app', new.gain_id, given);
  end if;
  return null;
end;
$$;
revoke all on function public.xp_from_app() from public, anon, authenticated;

create trigger progress_xp_award
  after insert on public.progress_xp
  for each row execute function public.xp_from_app();

create or replace function public.xp_from_lesson()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.credited and new.score >= (select pass_score from public.xp_rules())
     and not public.xp_by_app(new.user_id) then
    perform public.xp_award(new.user_id, 'lesson', new.slug, round(10 + 10 * least(new.score, 1))::int);
  end if;
  return null;
end;
$$;

create or replace function public.xp_from_exam()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.passed and not public.xp_by_app(new.user_id) then
    perform public.xp_award(new.user_id, 'exam', new.exam_id, (select exam_xp from public.xp_rules()));
  end if;
  return null;
end;
$$;

create or replace function public.xp_from_srs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reps int;
  paid int;
begin
  reps := case when (new.card -> 'fsrs' ->> 'reps') ~ '^\d{1,6}$' then (new.card -> 'fsrs' ->> 'reps')::int else 0 end;
  select h.reps into paid from public.xp_srs_high h where h.user_id = new.user_id and h.card_id = new.card_id;
  if reps <= coalesce(paid, 0) then
    return null;
  end if;
  insert into public.xp_srs_high (user_id, card_id, reps) values (new.user_id, new.card_id, reps)
  on conflict (user_id, card_id) do update set reps = excluded.reps;
  if not public.xp_by_app(new.user_id) then
    perform public.xp_award(new.user_id, 'srs', new.card_id || ':' || reps, reps - coalesce(paid, 0));
  end if;
  return null;
end;
$$;
