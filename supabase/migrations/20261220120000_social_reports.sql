-- App Store guideline 1.2: report a player, and hide blocked players from the league table.
--   * reports + report_user(): new. Nobody reads or writes the table through the API.
--   * league_board() and league_mine(): same signature and fields; members the caller blocked are left out.
--   * league_hidden_places(): new. The places those members hold, so the app can still number the rest correctly.

create table public.reports (
  id bigint generated always as identity primary key,
  -- The report outlives the account of the person who sent it; it goes with the account it is about.
  reporter uuid references auth.users (id) on delete set null,
  target uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  -- What the reporter saw: the person may rename themselves before anyone looks.
  target_handle text not null,
  target_name text not null default '',
  status text not null default 'new',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint reports_not_self check (reporter <> target),
  constraint reports_reason check (reason in ('name', 'abuse', 'cheating', 'other')),
  constraint reports_status check (status in ('new', 'resolved', 'dismissed'))
);
-- The same complaint is kept once while it is open.
create unique index reports_open_once on public.reports (reporter, target, reason) where status = 'new';
create index reports_target on public.reports (target);
create index reports_queue on public.reports (status, created_at);

-- No policies and no grants: rows arrive only through report_user(), which checks the caller and the limit.
alter table public.reports enable row level security;
revoke all on table public.reports from public, anon, authenticated;

create or replace function public.report_limit()
returns int
language sql
immutable
set search_path = ''
as $$ select 20 $$;

-- Works on anyone with a nickname, also when a block stands between the two. The person is not told.
create or replace function public.report_user(target text, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  them public.profiles;
begin
  if $2 is null or $2 not in ('name', 'abuse', 'cheating', 'other') then
    raise exception 'report_bad_reason' using errcode = '22023';
  end if;
  select * into them from public.profiles p where lower(p.handle::text) = lower(trim($1)) and p.user_id <> me;
  if them.user_id is null then
    raise exception 'friends_not_found' using errcode = 'P0002';
  end if;
  -- One caller at a time, so parallel calls cannot slip past the limit.
  perform pg_advisory_xact_lock(hashtextextended('report:' || me::text, 0));
  if exists (select 1 from public.reports r where r.reporter = me and r.target = them.user_id and r.reason = $2 and r.status = 'new') then
    return;
  end if;
  if (select count(*) from public.reports r where r.reporter = me and r.created_at > now() - interval '1 day') >= public.report_limit() then
    raise exception 'reports_too_many' using errcode = '54000';
  end if;
  insert into public.reports (reporter, target, reason, target_handle, target_name)
  values (me, them.user_id, $2, them.handle::text, them.display_name);
end;
$$;

revoke all on function public.report_limit() from public, anon, authenticated;
revoke all on function public.report_user(text, text) from public, anon;
grant execute on function public.report_user(text, text) to authenticated;

-- Places (1 = first) held this week by members the caller blocked. Same order as the board.
create or replace function public.league_hidden_places()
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
    select jsonb_agg(r.place order by r.place)
    from (
      select m.user_id, row_number() over (order by m.xp desc, m.joined_at, m.user_id) as place
      from public.league_members m
      where m.group_id = (select mine.group_id from public.league_members mine where mine.week_start = public.xp_week() and mine.user_id = me)
    ) r
    where exists (select 1 from public.friend_blocks b where b.blocker = me and b.blocked = r.user_id)
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.league_hidden_places() from public, anon;
grant execute on function public.league_hidden_places() to authenticated;

-- As before, minus the members the caller blocked. Group size, places and zones still count everyone.
create or replace function public.league_board()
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
        'course_id', p.course_id,
        'stage', p.stage,
        'xp', m.xp,
        'me', m.user_id = me
      ) order by m.xp desc, m.joined_at, m.user_id)
      from public.league_members m join public.profiles p on p.user_id = m.user_id
      where m.group_id = mine.group_id
        and not exists (select 1 from public.friend_blocks b where b.blocker = me and b.blocked = m.user_id)
    ), '[]'::jsonb),
    'last', case when last.user_id is null then null else jsonb_build_object(
      'week_start', last.week_start, 'tier', last.tier, 'rank', last.rank, 'result', last.result
    ) end
  );
end;
$$;

-- Older builds read this one.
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
        and not exists (select 1 from public.friend_blocks b where b.blocker = me and b.blocked = m.user_id)
    ), '[]'::jsonb),
    'last', case when last.user_id is null then null else jsonb_build_object(
      'week_start', last.week_start, 'tier', last.tier, 'rank', last.rank, 'result', last.result
    ) end
  );
end;
$$;
