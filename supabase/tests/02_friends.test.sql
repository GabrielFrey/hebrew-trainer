-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- A, B, C have profiles; D is anonymous; E is registered without a profile.
insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', false, 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'c@test.local', false, 'authenticated', 'authenticated'),
  ('44444444-4444-4444-4444-444444444444', null, true, 'authenticated', 'authenticated'),
  ('55555555-5555-5555-5555-555555555555', 'e@test.local', false, 'authenticated', 'authenticated');
insert into public.profiles (user_id, handle, display_name, avatar) values
  ('11111111-1111-1111-1111-111111111111', 'alice', 'Alice', 'crown'),
  ('22222222-2222-2222-2222-222222222222', 'Bob_2', 'Bob', 'biti'),
  ('33333333-3333-3333-3333-333333333333', 'carol', 'Carol', 'biti');
-- Bob studied today; Carol stopped a week ago.
insert into public.progress_profile (user_id, xp_total, streak) values
  ('22222222-2222-2222-2222-222222222222', 500, jsonb_build_object('count', 5, 'last_day', to_char(now() at time zone 'Asia/Jerusalem', 'YYYY-MM-DD'))),
  ('33333333-3333-3333-3333-333333333333', 900, jsonb_build_object('count', 9, 'last_day', to_char((now() at time zone 'Asia/Jerusalem') - interval '7 days', 'YYYY-MM-DD')));

create or replace function pg_temp.act_as(uid uuid, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text, true);
$$;

set local role authenticated;

-- Tables are read-only for clients.
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select throws_ok($$ insert into public.friend_links (requester, addressee, status) values (auth.uid(), '22222222-2222-2222-2222-222222222222', 'accepted') $$, '42501', null, 'no direct insert of a friendship');
select throws_ok($$ insert into public.friend_blocks (blocker, blocked) values (auth.uid(), '22222222-2222-2222-2222-222222222222') $$, '42501', null, 'no direct insert of a block');
select throws_ok($$ select public.friend_card(auth.uid(), '22222222-2222-2222-2222-222222222222') $$, '42501', null, 'internal card helper is not callable');

-- Search is exact and shows only the public card.
select is(public.friend_find('bob_2') ->> 'handle', 'Bob_2', 'find by exact nickname, any case');
select is(public.friend_find('bob'), null, 'no partial match');
select is(public.friend_find('alice'), null, 'cannot find yourself');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.friend_find('Bob_2')) k),
  array['avatar', 'display_name', 'handle', 'league_tier', 'state', 'streak', 'weekly_xp'],
  'the card has only the public fields'
);
select is((public.friend_find('Bob_2') ->> 'streak')::int, 5, 'streak of someone active today');
select is((public.friend_find('carol') ->> 'streak')::int, 0, 'a broken streak shows 0');

-- Request and accept.
select is(public.friend_request('Bob_2') ->> 'state', 'outgoing', 'A asks B');
select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select is((select count(*)::int from public.friend_links), 0, 'C does not see the A-B request');
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select is((public.friend_list() -> 'people' -> 0 ->> 'state'), 'incoming', 'B sees the incoming request');
select throws_ok($$ update public.friend_links set status = 'accepted' $$, '42501', null, 'B cannot accept by writing the table');
select is(public.friend_respond('alice', true) ->> 'state', 'friend', 'B accepts');
select is(public.friend_request('alice') ->> 'state', 'friend', 'asking a friend again changes nothing');
select is((select count(*)::int from public.friend_links), 1, 'one link per pair');

-- Blocks hide both ways and stay private.
select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select lives_ok($$ select public.friend_block('alice') $$, 'C blocks A');
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select is(public.friend_find('carol'), null, 'A cannot find C who blocked her');
select throws_ok($$ select public.friend_request('carol') $$, 'P0002', 'friends_not_found', 'A cannot ask C');
select is((select count(*)::int from public.friend_blocks), 0, 'A does not see that she is blocked');
select pg_temp.act_as('33333333-3333-3333-3333-333333333333');
select lives_ok($$ select public.friend_unblock('alice') $$, 'C unblocks A');

-- Remove ends the friendship for both.
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select public.friend_remove('bob_2');
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select is(jsonb_array_length(public.friend_list() -> 'people'), 0, 'removed for B too');

-- Only registered learners with a profile.
select pg_temp.act_as('44444444-4444-4444-4444-444444444444', true);
select throws_ok($$ select public.friend_find('alice') $$, '42501', 'friends_need_account', 'anonymous users have no friends');
select pg_temp.act_as('55555555-5555-5555-5555-555555555555');
select throws_ok($$ select public.friend_list() $$, 'P0002', 'friends_need_profile', 'a profile comes first');

select * from finish();
rollback;
