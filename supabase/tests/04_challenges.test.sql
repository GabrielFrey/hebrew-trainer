-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', false, 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'c@test.local', false, 'authenticated', 'authenticated'),
  ('55555555-5555-5555-5555-555555555555', 'd@test.local', false, 'authenticated', 'authenticated');
insert into public.profiles (user_id, handle) values
  ('11111111-1111-1111-1111-111111111111', 'alice'),
  ('22222222-2222-2222-2222-222222222222', 'bob'),
  ('33333333-3333-3333-3333-333333333333', 'carol'),
  ('55555555-5555-5555-5555-555555555555', 'dan');
insert into public.friend_links (requester, addressee, status) values
  ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'accepted'),
  ('11111111-1111-1111-1111-111111111111', '55555555-5555-5555-5555-555555555555', 'accepted');

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', false)::text, true);
$$;

set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select throws_ok($$ select public.challenge_send('carol', 3) $$, 'P0002', 'challenge_not_friend', 'only friends can be challenged');
select throws_ok($$ select public.challenge_send('bob', 5) $$, '22023', 'challenge_days', 'only 1, 3 or 7 days');
select lives_ok($$ select public.challenge_send('bob', 3) $$, 'A challenges B');
select throws_ok($$ select public.challenge_send('Bob', 1) $$, '23505', 'challenge_exists', 'one open challenge per pair');
select throws_ok($$ select count(*) from public.challenges $$, '42501', null, 'the table is not readable directly');
select throws_ok($$ select public.challenge_respond((public.challenge_list() -> 0 ->> 'id')::bigint, true) $$, 'P0002', 'challenge_not_found', 'the sender cannot accept for the other side');

select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select is(jsonb_array_length(public.challenge_list()), 0, 'C sees nothing of the A-B challenge');

select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select is(public.challenge_list() -> 0 ->> 'status', 'pending', 'B sees the incoming challenge');
select lives_ok($$ select public.challenge_respond((public.challenge_list() -> 0 ->> 'id')::bigint, true) $$, 'B accepts');

select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l1', 1);
select is((public.challenge_list() -> 0 ->> 'my_xp')::int, 20, 'live score comes from the XP ledger');
select is((public.challenge_list() -> 0 ->> 'their_xp')::int, 0, 'and so does the friend''s');
select throws_ok($$ select public.challenge_finish_due() $$, '42501', null, 'settling is internal');

reset role;
select is(public.challenge_finish_due(now() + interval '4 days'), 1, 'a finished challenge is settled');
select is(public.challenge_finish_due(now() + interval '4 days'), 0, 'settling again changes nothing');
set local role authenticated;
select is(public.challenge_list() -> 0 ->> 'result', 'won', 'A won');

-- Unfriending ends an open challenge; an unanswered one expires.
select public.challenge_send('bob', 1);
select public.friend_remove('bob');
select public.challenge_send('dan', 7);
reset role;
select public.challenge_finish_due(now() + interval '4 days');
select is(
  (select string_agg(status, ',' order by id) from public.challenges),
  'finished,cancelled,expired',
  'unfriending cancels, silence expires'
);
set local role authenticated;
select is(jsonb_array_length(public.challenge_list()), 2, 'cancelled challenges are not listed');

select * from finish();
rollback;
