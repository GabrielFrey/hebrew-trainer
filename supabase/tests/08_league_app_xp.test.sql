-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', false, 'authenticated', 'authenticated');
insert into public.profiles (user_id, handle) values ('11111111-1111-1111-1111-111111111111', 'alice');

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create or replace function pg_temp.xp(part text) returns int language sql as $$ select (public.xp_summary() ->> part)::int $$;

set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');

insert into public.progress_xp (user_id, gain_id, xp) values (auth.uid(), 'g1', 96);
select is(pg_temp.xp('week'), 96, 'the week gets exactly the XP the app gave');
insert into public.progress_xp (user_id, gain_id, xp) values (auth.uid(), 'g2', 5);
select is(pg_temp.xp('week'), 101, 'a review answer adds its 5');
insert into public.progress_xp (user_id, gain_id, xp) values (auth.uid(), 'g2', 5) on conflict do nothing;
select is(pg_temp.xp('week'), 101, 'the same gain synced twice counts once');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l1', 1);
insert into public.progress_exams (user_id, exam_id, best, passed) values (auth.uid(), 'e1', 1, true);
insert into public.progress_srs (user_id, card_id, card, updated_at) values (auth.uid(), 'c1', '{"fsrs":{"reps":3}}', now());
select is(pg_temp.xp('week'), 101, 'progress rows add nothing on top');
insert into public.progress_xp (user_id, gain_id, xp, earned_at) values (auth.uid(), 'old', 40, now() - interval '8 days');
select is(pg_temp.xp('week'), 101, 'XP from an earlier week stays out of this week');
select is(pg_temp.xp('total'), 141, 'but counts in the all-time total');
select throws_ok($$ insert into public.progress_xp (user_id, gain_id, xp) values (auth.uid(), 'big', 2001) $$,
  '23514', null, 'one row is bounded');
select throws_ok($$ insert into public.progress_xp (user_id, gain_id, xp) values ('22222222-2222-2222-2222-222222222222', 'x', 5) $$,
  '42501', null, 'nobody adds XP for another learner');
insert into public.progress_xp (user_id, gain_id, xp) select auth.uid(), 'many' || n, 2000 from generate_series(1, 8) n;
select is(pg_temp.xp('week'), 101, 'a day is bounded: lessons claimed all at once count nothing');
reset role;
set local role authenticated;
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l1', 1);
select is(pg_temp.xp('total'), 20, 'an older build keeps the old rule');
select * from finish();
rollback;
