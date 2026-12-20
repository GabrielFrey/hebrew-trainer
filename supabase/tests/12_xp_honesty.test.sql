-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', false, 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'c@test.local', false, 'authenticated', 'authenticated'),
  ('44444444-4444-4444-4444-444444444444', null, true, 'authenticated', 'authenticated');
insert into public.profiles (user_id, handle) values
  ('11111111-1111-1111-1111-111111111111', 'alice'),
  ('22222222-2222-2222-2222-222222222222', 'bob');

create or replace function pg_temp.act_as(uid uuid, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text, true);
$$;
create or replace function pg_temp.week(uid uuid) returns int language sql as $$
  select coalesce(sum(amount), 0)::int from public.xp_events where user_id = uid and weekly and week_start = public.xp_week()
$$;
create or replace function pg_temp.flags(uid uuid) returns text language sql as $$
  select coalesce(string_agg(reason, ',' order by id), '') from public.xp_anomalies where user_id = uid
$$;

-- Lessons: up to 400 each, and not two within 30 seconds.
set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
insert into public.progress_xp (user_id, gain_id, xp, earned_at) values (auth.uid(), 'l1', 180, now() - interval '10 minutes');
insert into public.progress_xp (user_id, gain_id, xp, earned_at) values (auth.uid(), 'l2', 1500, now() - interval '5 minutes');
insert into public.progress_xp (user_id, gain_id, xp, earned_at) values (auth.uid(), 'l3', 200, now() - interval '5 minutes' + interval '10 seconds');
insert into public.progress_xp (user_id, gain_id, xp, earned_at) values (auth.uid(), 'l4', 120, now());
reset role;
select is(pg_temp.week('11111111-1111-1111-1111-111111111111'), 180 + 400 + 120, 'a real lesson counts in full, a huge one is cut to 400, one 10 s after another counts nothing');
select is(pg_temp.flags('11111111-1111-1111-1111-111111111111'), 'lesson_cap,too_fast', 'both cuts are logged');
select is((select claimed from public.xp_anomalies where gain_id = 'l2'), 1500, 'the log keeps what the phone claimed');
select is((select given from public.xp_anomalies where gain_id = 'l2'), 400, 'and what was counted');

-- A batch of lessons done offline and uploaded together still counts when they were minutes apart.
set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
insert into public.progress_xp (user_id, gain_id, xp, earned_at)
  select auth.uid(), 'batch' || n, 100, now() - interval '3 hours' + n * interval '2 minutes' from generate_series(1, 5) n;
reset role;
select is(pg_temp.week('11111111-1111-1111-1111-111111111111'), 700 + 500, 'offline lessons uploaded at once all count');

-- Reviews: 5 each, 300 a day.
set local role authenticated;
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
insert into public.progress_xp (user_id, gain_id, xp) select auth.uid(), 'r' || n, 5 from generate_series(1, 70) n;
reset role;
select is(pg_temp.week('22222222-2222-2222-2222-222222222222'), 300, 'review XP stops at 300 a day');
select ok(pg_temp.flags('22222222-2222-2222-2222-222222222222') like 'reviews_per_day%', 'and the rest is logged');

-- Lessons a day.
set local role authenticated;
select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
insert into public.progress_xp (user_id, gain_id, xp, earned_at)
  select auth.uid(), 'd' || n, 50, now() - interval '20 hours' + n * interval '1 minute' from generate_series(1, 45) n;
reset role;
select is((select count(*)::int from public.xp_events where user_id = '33333333-3333-3333-3333-333333333333' and kind = 'app'), 40, 'at most 40 lessons count a day');
select is((select count(*)::int from public.xp_anomalies where user_id = '33333333-3333-3333-3333-333333333333' and reason = 'lessons_per_day'), 5, 'the extra five are logged');

-- A phone that ever sent its own XP never gets the old formulas again, even after weeks of silence.
update public.progress_xp set received_at = now() - interval '30 days', earned_at = now() - interval '30 days'
  where user_id = '22222222-2222-2222-2222-222222222222';
set local role authenticated;
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'old-path', 1);
reset role;
select is(pg_temp.week('22222222-2222-2222-2222-222222222222'), 300, 'the old lesson formula stays closed');

-- A recreated progress row cannot start below what the server counted.
set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
insert into public.progress_profile (user_id, xp_total) values (auth.uid(), 0);
select is((select xp_total from public.progress_profile where user_id = auth.uid()), 1200, 'a new row starts at the counted XP');
delete from public.progress_profile where user_id = auth.uid();
insert into public.progress_profile (user_id, xp_total) values (auth.uid(), 5000);
select is((select xp_total from public.progress_profile where user_id = auth.uid()), 5000, 'a higher number from the phone is kept');

-- Nobody but the server reads the log or the rate counters.
select throws_ok($$ select count(*) from public.xp_anomalies $$, '42501', null, 'the anomaly log is not readable');
select throws_ok($$ select count(*) from public.rpc_hits $$, '42501', null, 'the rate counters are not readable');

-- Rate limits.
select lives_ok($$ select public.handle_available('h' || n) from generate_series(1, 60) n $$, '60 nickname checks a minute are fine');
select throws_ok($$ select public.handle_available('one_more') $$, '54000', 'handle_slow_down', 'the 61st is refused');
select lives_ok($$ select public.friend_find('bob') from generate_series(1, 30) n $$, '30 searches a minute are fine');
select throws_ok($$ select public.friend_find('bob') $$, '54000', 'friends_slow_down', 'the 31st is refused');

-- Guests get no events and no XP summary.
select pg_temp.act_as('44444444-4444-4444-4444-444444444444', true);
select is(public.events_current('en'), '[]'::jsonb, 'a guest sees no events');
select is(public.xp_summary(), null, 'a guest gets no XP summary');

select * from finish();
rollback;
