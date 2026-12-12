-- League screen (profile modal + "League" tab). Additive only: nothing existing is renamed, dropped or redefined.
--   * profiles.stage: the learner's current stage on the path (starter, beginner, ...), written by the owner's app.
--   * league_board(): the same week as league_mine(), with each member's course and stage for the table.
-- league_mine() is unchanged, so older app builds keep working.

alter table public.profiles add column if not exists stage text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_stage_format') then
    alter table public.profiles add constraint profiles_stage_format check (stage is null or stage ~ '^[a-z0-9_-]{1,24}$');
  end if;
end $$;

grant insert (stage) on table public.profiles to authenticated;
grant update (stage) on table public.profiles to authenticated;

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
    ), '[]'::jsonb),
    'last', case when last.user_id is null then null else jsonb_build_object(
      'week_start', last.week_start, 'tier', last.tier, 'rank', last.rank, 'result', last.result
    ) end
  );
end;
$$;

revoke all on function public.league_board() from public, anon;
grant execute on function public.league_board() to authenticated;
