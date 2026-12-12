-- Stages 3-4: XP ledger on the server, friends rating and weekly leagues.
-- The app still grades lessons on the phone. The server awards XP itself from the synced progress
-- rows, once per lesson / exam / review step, with daily caps, so a client cannot write XP directly.
-- Days and league weeks run on Asia/Jerusalem time; a week is Sunday 00:00 to Saturday 23:59.

create or replace function public.xp_day(p_at timestamptz default now())
returns date
language sql
stable
set search_path = ''
as $$ select (p_at at time zone 'Asia/Jerusalem')::date $$;

create or replace function public.xp_week(p_at timestamptz default now())
returns date
language sql
stable
set search_path = ''
as $$ select public.xp_day(p_at) - extract(dow from public.xp_day(p_at))::int $$;

-- Daily caps and the rules in one place.
create or replace function public.xp_rules()
returns table (lessons_per_day int, srs_per_day int, exam_xp int, pass_score double precision)
language sql
immutable
set search_path = ''
as $$ select 40, 300, 50, 0.8::double precision $$;

create table public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  ref text not null,
  amount integer not null,
  -- false for progress made before the ledger existed: it counts toward all-time XP only.
  weekly boolean not null default true,
  day date not null,
  week_start date not null,
  created_at timestamptz not null default now(),
  constraint xp_events_kind check (kind in ('lesson', 'exam', 'srs')),
  constraint xp_events_amount check (amount >= 0)
);
-- A lesson or an exam pays once, however many times its row is synced.
create unique index xp_events_once on public.xp_events (user_id, kind, ref) where kind in ('lesson', 'exam');
create index xp_events_user_week on public.xp_events (user_id, week_start) where weekly;
create index xp_events_user_day on public.xp_events (user_id, day, kind) where weekly;

-- Highest FSRS repetition count already paid for each card.
create table public.xp_srs_high (
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id text not null,
  reps integer not null,
  primary key (user_id, card_id)
);

alter table public.xp_events enable row level security;
alter table public.xp_srs_high enable row level security;
revoke all on public.xp_events from anon, authenticated;
revoke all on public.xp_srs_high from anon, authenticated;
grant select on public.xp_events to authenticated;
create policy xp_events_own on public.xp_events for select to authenticated using (user_id = auth.uid());

-- ---------- Leagues ----------

create table public.league_groups (
  id bigint generated always as identity primary key,
  week_start date not null,
  tier smallint not null,
  closed_at timestamptz,
  constraint league_groups_tier check (tier between 1 and 8)
);
create index league_groups_week on public.league_groups (week_start, tier);

create table public.league_members (
  week_start date not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id bigint not null references public.league_groups (id) on delete cascade,
  tier smallint not null,
  xp integer not null default 0,
  joined_at timestamptz not null default now(),
  rank integer,
  result text,
  primary key (week_start, user_id),
  constraint league_members_result check (result in ('up', 'down', 'stay'))
);
create index league_members_group on public.league_members (group_id, xp desc);
create index league_members_user on public.league_members (user_id, week_start desc);

alter table public.league_groups enable row level security;
alter table public.league_members enable row level security;
revoke all on public.league_groups from anon, authenticated;
revoke all on public.league_members from anon, authenticated;

-- Group size and how many go up / down. Small groups (while there are few learners) move fewer people:
-- 30 people -> 5 up and 5 down; 6 -> 1 and 1; 1-5 -> the leader goes up, nobody goes down.
create or replace function public.league_size()
returns int
language sql
immutable
set search_path = ''
as $$ select 30 $$;

create or replace function public.league_moves(p_count int, p_tier int)
returns table (up int, down int)
language sql
immutable
set search_path = ''
as $$
  select
    case when p_tier < 8 then least(5, ceil(p_count * 5 / 30.0))::int else 0 end,
    case when p_tier > 1 then least(5, floor(p_count * 5 / 30.0))::int else 0 end
$$;

-- Put a learner with a profile into a group of their tier for this week (real people only, no bots).
create or replace function public.league_join(p_user uuid, p_week date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_tier smallint;
  gid bigint;
begin
  select league_tier into my_tier from public.profiles where user_id = p_user;
  if my_tier is null or exists (select 1 from public.league_members where week_start = p_week and user_id = p_user) then
    return;
  end if;
  -- One joiner at a time per week and tier, so a group never grows past its size.
  perform pg_advisory_xact_lock(hashtext('league:' || p_week::text || ':' || my_tier::text));
  select g.id into gid
  from public.league_groups g
  where g.week_start = p_week and g.tier = my_tier and g.closed_at is null
    and (select count(*) from public.league_members m where m.group_id = g.id) < public.league_size()
  order by g.id
  limit 1;
  if gid is null then
    insert into public.league_groups (week_start, tier) values (p_week, my_tier) returning id into gid;
  end if;
  insert into public.league_members (week_start, user_id, group_id, tier, xp)
  values (
    p_week, p_user, gid, my_tier,
    coalesce((select sum(amount) from public.xp_events where user_id = p_user and weekly and week_start = p_week), 0)
  )
  on conflict do nothing;
end;
$$;

-- Record XP once and add it to this week's league standing.
create or replace function public.xp_award(p_user uuid, p_kind text, p_ref text, p_amount int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  d date := public.xp_day();
  w date := public.xp_week();
  rules record;
  given int := greatest(p_amount, 0);
  inserted int;
begin
  select * into rules from public.xp_rules();
  if p_kind = 'lesson' then
    if (select count(*) from public.xp_events where user_id = p_user and day = d and kind = 'lesson' and weekly) >= rules.lessons_per_day then
      given := 0;
    end if;
  elsif p_kind = 'srs' then
    given := least(given, greatest(rules.srs_per_day - coalesce((
      select sum(amount) from public.xp_events where user_id = p_user and day = d and kind = 'srs' and weekly
    ), 0), 0));
    if given = 0 then
      return 0;
    end if;
  end if;
  if p_kind in ('lesson', 'exam') then
    insert into public.xp_events (user_id, kind, ref, amount, day, week_start)
    values (p_user, p_kind, p_ref, given, d, w)
    on conflict (user_id, kind, ref) where kind in ('lesson', 'exam') do nothing;
  else
    insert into public.xp_events (user_id, kind, ref, amount, day, week_start)
    values (p_user, p_kind, p_ref, given, d, w);
  end if;
  get diagnostics inserted = row_count;
  if inserted = 0 or given = 0 then
    return 0;
  end if;
  if not exists (select 1 from public.league_members where week_start = w and user_id = p_user) then
    perform public.league_join(p_user, w);
  else
    update public.league_members set xp = xp + given where week_start = w and user_id = p_user;
  end if;
  return given;
end;
$$;

-- ---------- Triggers on the synced progress ----------

create or replace function public.xp_from_lesson()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.credited and new.score >= (select pass_score from public.xp_rules()) then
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
  if new.passed then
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
  perform public.xp_award(new.user_id, 'srs', new.card_id || ':' || reps, reps - coalesce(paid, 0));
  return null;
end;
$$;

-- Progress made before the ledger: all-time XP only, so the first week stays fair.
insert into public.xp_events (user_id, kind, ref, amount, weekly, day, week_start)
select user_id, 'lesson', slug, round(10 + 10 * least(score, 1))::int, false, public.xp_day(), public.xp_week()
from public.progress_lessons
where not credited and score >= 0.8;

insert into public.xp_events (user_id, kind, ref, amount, weekly, day, week_start)
select user_id, 'exam', exam_id, 50, false, public.xp_day(), public.xp_week()
from public.progress_exams
where passed;

insert into public.xp_srs_high (user_id, card_id, reps)
select user_id, card_id, (card -> 'fsrs' ->> 'reps')::int
from public.progress_srs
where (card -> 'fsrs' ->> 'reps') ~ '^\d{1,6}$' and (card -> 'fsrs' ->> 'reps')::int > 0;

insert into public.xp_events (user_id, kind, ref, amount, weekly, day, week_start)
select user_id, 'srs', 'before-ledger', sum(reps)::int, false, public.xp_day(), public.xp_week()
from public.xp_srs_high
group by user_id;

create trigger progress_lessons_xp
  after insert or update on public.progress_lessons
  for each row execute function public.xp_from_lesson();
create trigger progress_exams_xp
  after insert or update on public.progress_exams
  for each row execute function public.xp_from_exam();
create trigger progress_srs_xp
  after insert or update on public.progress_srs
  for each row execute function public.xp_from_srs();

-- ---------- Week close ----------

-- Close every group whose week has ended: rank, move people up or down, set their tier for next week.
-- Safe to run any number of times; a group is closed once.
create or replace function public.league_close_due(p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  g record;
  n int;
  moves record;
  closed int := 0;
begin
  for g in
    select * from public.league_groups
    where closed_at is null and ((week_start + 7)::timestamp at time zone 'Asia/Jerusalem') <= p_now
    order by id
    for update skip locked
  loop
    select count(*) into n from public.league_members where group_id = g.id;
    select * into moves from public.league_moves(n, g.tier);
    with ranked as (
      select user_id, xp, row_number() over (order by xp desc, joined_at, user_id) as r
      from public.league_members where group_id = g.id
    )
    update public.league_members m
    set rank = ranked.r,
        result = case
          when ranked.r <= moves.up and ranked.xp > 0 then 'up'
          when ranked.r > n - moves.down then 'down'
          else 'stay'
        end
    from ranked
    where m.group_id = g.id and m.user_id = ranked.user_id;
    update public.profiles p
    set league_tier = least(8, greatest(1, m.tier + case m.result when 'up' then 1 when 'down' then -1 else 0 end))
    from public.league_members m
    where m.group_id = g.id and m.user_id = p.user_id and m.result <> 'stay';
    update public.league_groups set closed_at = p_now where id = g.id;
    closed := closed + 1;
  end loop;
  return closed;
end;
$$;

-- Hourly; closing is idempotent, so a missed or doubled run is harmless.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('biti-league-close', '5 * * * *', 'select public.league_close_due()');
  end if;
end;
$$;

-- ---------- What the app reads ----------

create or replace function public.xp_week_of(p_user uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount), 0)::int from public.xp_events
  where user_id = p_user and weekly and week_start = public.xp_week();
$$;

-- The caller's own XP: all time, this week, today.
create or replace function public.xp_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'total', coalesce(sum(amount), 0),
    'week', coalesce(sum(amount) filter (where weekly and week_start = public.xp_week()), 0),
    'today', coalesce(sum(amount) filter (where weekly and day = public.xp_day()), 0)
  )
  from public.xp_events where user_id = auth.uid();
$$;

-- Friend card now carries weekly XP.
create or replace function public.friend_card(p_me uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'handle', p.handle::text,
    'display_name', p.display_name,
    'avatar', p.avatar,
    'league_tier', p.league_tier,
    'streak', public.friend_streak(p.user_id),
    'weekly_xp', case when l.status = 'accepted' or p.user_id = p_me then public.xp_week_of(p.user_id) end,
    'state', case
      when p.user_id = p_me then 'me'
      when l.status = 'accepted' then 'friend'
      when l.status = 'pending' and l.requester = p_me then 'outgoing'
      when l.status = 'pending' then 'incoming'
      else 'none'
    end
  )
  from public.profiles p
  left join public.friend_links l
    on least(l.requester, l.addressee) = least(p_me, p.user_id)
   and greatest(l.requester, l.addressee) = greatest(p_me, p.user_id)
  where p.user_id = p_user;
$$;

-- Friends and me, ordered by XP this week.
create or replace function public.friend_rating()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
begin
  return coalesce((
    select jsonb_agg(card order by (card ->> 'weekly_xp')::int desc, card ->> 'handle')
    from (
      select public.friend_card(me, me) as card
      union all
      select public.friend_card(me, case when l.requester = me then l.addressee else l.requester end)
      from public.friend_links l
      where (l.requester = me or l.addressee = me) and l.status = 'accepted'
    ) cards
  ), '[]'::jsonb);
end;
$$;

-- The caller's league this week: group standings with public fields only, plus last week's result.
create or replace function public.league_mine()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  w date := public.xp_week();
  mine public.league_members;
  last public.league_members;
  n int := 0;
  moves record;
  tier smallint;
begin
  select league_tier into tier from public.profiles where user_id = me;
  select * into mine from public.league_members where week_start = w and user_id = me;
  select * into last from public.league_members
  where user_id = me and week_start < w and result is not null
  order by week_start desc limit 1;
  if mine.group_id is not null then
    select count(*) into n from public.league_members where group_id = mine.group_id;
  end if;
  select * into moves from public.league_moves(n, coalesce(mine.tier, tier));
  return jsonb_build_object(
    'week_start', w,
    'ends_at', ((w + 7)::timestamp at time zone 'Asia/Jerusalem'),
    'tier', coalesce(mine.tier, tier),
    'joined', mine.group_id is not null,
    'up', moves.up,
    'down', moves.down,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'handle', p.handle::text,
        'display_name', p.display_name,
        'avatar', p.avatar,
        'xp', m.xp,
        'me', m.user_id = me
      ) order by m.xp desc, m.joined_at, m.user_id)
      from public.league_members m join public.profiles p on p.user_id = m.user_id
      where m.group_id = mine.group_id
    ), '[]'::jsonb),
    'last', case when last.user_id is null then null else jsonb_build_object(
      'week_start', last.week_start, 'tier', last.tier, 'rank', last.rank, 'result', last.result
    ) end
  );
end;
$$;

-- Internal: not callable from the API.
revoke all on function public.xp_rules() from public, anon, authenticated;
revoke all on function public.league_size() from public, anon, authenticated;
revoke all on function public.league_moves(int, int) from public, anon, authenticated;
revoke all on function public.league_join(uuid, date) from public, anon, authenticated;
revoke all on function public.xp_award(uuid, text, text, int) from public, anon, authenticated;
revoke all on function public.xp_from_lesson() from public, anon, authenticated;
revoke all on function public.xp_from_exam() from public, anon, authenticated;
revoke all on function public.xp_from_srs() from public, anon, authenticated;
revoke all on function public.league_close_due(timestamptz) from public, anon, authenticated;
revoke all on function public.xp_week_of(uuid) from public, anon, authenticated;
revoke all on function public.friend_card(uuid, uuid) from public, anon, authenticated;

revoke all on function public.xp_summary() from public, anon;
revoke all on function public.friend_rating() from public, anon;
revoke all on function public.league_mine() from public, anon;
grant execute on function public.xp_summary() to authenticated;
grant execute on function public.friend_rating() to authenticated;
grant execute on function public.league_mine() to authenticated;
