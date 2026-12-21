-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- A and C have profiles; B is registered without a profile; D is anonymous.
insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', false, 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'c@test.local', false, 'authenticated', 'authenticated'),
  ('44444444-4444-4444-4444-444444444444', null, true, 'authenticated', 'authenticated');
insert into public.profiles (user_id, handle) values
  ('11111111-1111-1111-1111-111111111111', 'alice'),
  ('33333333-3333-3333-3333-333333333333', 'carol');

create or replace function pg_temp.act_as(uid uuid, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text, true);
$$;
create or replace function pg_temp.xp(part text) returns int language sql as $$ select (public.xp_summary() ->> part)::int $$;

set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');

-- Lessons: 10 + 10 x score, once, only when passed and not credited.
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l1', 0.9);
select is(pg_temp.xp('total'), 19, 'a passed lesson gives 10 + 10 x score');
update public.progress_lessons set score = 1, updated_at = now() + interval '1 minute' where slug = 'l1';
select is(pg_temp.xp('total'), 19, 'a lesson pays once, even with a better score');
insert into public.progress_lessons (user_id, slug, score, credited) values (auth.uid(), 'l2', 1, true);
select is(pg_temp.xp('total'), 19, 'a credited lesson gives nothing');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l3', 0.5);
select is(pg_temp.xp('total'), 19, 'a failed lesson gives nothing');
update public.progress_lessons set score = 0.9 where slug = 'l3';
select is(pg_temp.xp('total'), 38, 'passing it later pays');

-- Exams: 50, once.
insert into public.progress_exams (user_id, exam_id, best, passed) values (auth.uid(), 'e1', 0.9, true);
update public.progress_exams set attempts = 2 where exam_id = 'e1';
select is(pg_temp.xp('total'), 88, 'a passed exam gives 50 once');

-- Reviews: +1 per FSRS repetition, never twice for the same step.
insert into public.progress_srs (user_id, card_id, card, updated_at) values (auth.uid(), 'c1', '{"fsrs":{"reps":3}}', now());
select is(pg_temp.xp('total'), 91, 'new card with 3 repetitions gives 3');
update public.progress_srs set card = '{"fsrs":{"reps":5}}', updated_at = now() + interval '1 minute' where card_id = 'c1';
update public.progress_srs set card = '{"fsrs":{"reps":4}}', updated_at = now() + interval '2 minutes' where card_id = 'c1';
update public.progress_srs set card = '{"fsrs":{"reps":5}}', updated_at = now() + interval '3 minutes' where card_id = 'c1';
select is(pg_temp.xp('total'), 93, 'only growth past the highest paid count pays');
select is(pg_temp.xp('week'), 93, 'all of it counts this week');
select is(pg_temp.xp('today'), 93, 'and today');

-- Daily caps.
insert into public.progress_lessons (user_id, slug, score) select auth.uid(), 'cap' || i, 1 from generate_series(1, 45) i;
select is((select count(*)::int from public.xp_events where kind = 'lesson' and amount > 0), 40, 'at most 40 lessons pay per day');
insert into public.progress_srs (user_id, card_id, card, updated_at) values (auth.uid(), 'c2', '{"fsrs":{"reps":400}}', now());
select is((select sum(amount)::int from public.xp_events where kind = 'srs'), 300, 'at most 300 review XP per day');

-- Clients cannot write or peek.
select throws_ok($$ insert into public.xp_events (user_id, kind, ref, amount, day, week_start) values (auth.uid(), 'exam', 'x', 1000, current_date, current_date) $$, '42501', null, 'no direct XP writes');
select throws_ok($$ select public.xp_award(auth.uid(), 'exam', 'y', 1000) $$, '42501', null, 'award function is internal');
select throws_ok($$ select public.league_close_due() $$, '42501', null, 'week close is internal');
select throws_ok($$ select count(*) from public.league_members $$, '42501', null, 'league tables are not readable directly');

-- League: A joined this week with her XP; others see only public fields.
select is((public.league_mine() ->> 'joined')::boolean, true, 'earning XP with a profile joins the league');
select is((public.league_mine() -> 'members' -> 0 ->> 'xp')::int, pg_temp.xp('week'), 'standing equals weekly XP');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.league_mine() -> 'members' -> 0) k),
  array['avatar', 'display_name', 'handle', 'me', 'xp'],
  'members carry only public fields'
);

select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l1', 1);
select is((select count(*)::int from public.xp_events), 1, 'B sees only his own XP');
select throws_ok($$ select public.league_mine() $$, 'P0002', 'friends_need_profile', 'league needs a profile');
select pg_temp.act_as('44444444-4444-4444-4444-444444444444', true);
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l1', 1);
select is((select coalesce(sum(amount), 0)::int from public.xp_events where user_id = auth.uid()), 20, 'anonymous learners still earn XP');

-- Friends see weekly XP; strangers do not.
select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select is(public.friend_find('alice') ->> 'weekly_xp', null, 'a stranger does not see weekly XP');
reset role;
insert into public.friend_links (requester, addressee, status) values ('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', 'accepted');
set local role authenticated;
select is((public.friend_rating() -> 0 ->> 'handle'), 'alice', 'rating puts the friend with more XP first');
select is((public.friend_rating() -> 1 ->> 'state'), 'me', 'and includes me');

-- Groups never grow past 30.
reset role;
insert into auth.users (id, email, is_anonymous, aud, role)
select ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'g' || i || '@test.local', false, 'authenticated', 'authenticated' from generate_series(1, 31) i;
insert into public.profiles (user_id, handle, league_tier)
select ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'g_' || i, 2 from generate_series(1, 31) i;
select public.league_join(('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, public.xp_week()) from generate_series(1, 31) i;
select is((select max(c)::int from (select count(*) c from public.league_members m join public.league_groups g on g.id = m.group_id where g.tier = 2 group by g.id) x), 30, 'a full group of 30 opens a new one');

-- Week close: 6 people in Silver, last week.
insert into public.league_groups (week_start, tier) values (public.xp_week() - 7, 3);
update public.profiles set league_tier = 3 where handle in ('g_1', 'g_2', 'g_3', 'g_4', 'g_5', 'g_6');
insert into public.league_members (week_start, user_id, group_id, tier, xp)
select public.xp_week() - 7, ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, (select max(id) from public.league_groups), 3, (6 - i) * 10
from generate_series(1, 6) i;
select is(public.league_close_due(), 1, 'one finished group closes');
select is(
  (select string_agg(handle || ':' || league_tier, ',' order by handle) from public.profiles where handle in ('g_1', 'g_2', 'g_6')),
  'g_1:4,g_2:3,g_6:2',
  'leader goes up, last goes down, the rest stay'
);
select is(public.league_close_due(), 0, 'closing again changes nothing');
select is((select league_tier from public.profiles where handle = 'g_1')::int, 4, 'tier moved only once');

select * from finish();
rollback;
