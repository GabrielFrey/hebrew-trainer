-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- Two registered users and one anonymous user.
insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', false, 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', null, true, 'authenticated', 'authenticated');

create or replace function pg_temp.act_as(uid uuid, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text, true);
$$;

set local role authenticated;

-- A registers a profile.
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select lives_ok($$ insert into public.profiles (user_id, handle, display_name, avatar, ui_lang) values (auth.uid(), 'Alice_1', 'Alice', 'crown', 'uk') $$, 'own profile insert');
select is((select count(*)::int from public.profiles), 1, 'A sees her row');
select throws_ok($$ update public.profiles set league_tier = 8 where user_id = auth.uid() $$, '42501', null, 'league tier is not writable by the client');
select throws_ok($$ insert into public.profiles (user_id, handle) values ('22222222-2222-2222-2222-222222222222', 'not_mine') $$, '42501', null, 'cannot create a profile for someone else');
select throws_ok($$ update public.profiles set time_zone = 'Mars/Base' where user_id = auth.uid() $$, '22023', null, 'unknown time zone is refused');

-- B registers and cannot see or change A.
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select throws_ok($$ insert into public.profiles (user_id, handle) values (auth.uid(), 'alice_1') $$, '23505', null, 'handle is unique regardless of case');
select throws_ok($$ insert into public.profiles (user_id, handle) values (auth.uid(), 'Admin') $$, '23514', null, 'reserved handle');
select throws_ok($$ insert into public.profiles (user_id, handle) values (auth.uid(), 'a b') $$, '23514', null, 'handle format');
select lives_ok($$ insert into public.profiles (user_id, handle) values (auth.uid(), 'bob') $$, 'B profile insert');
select is((select count(*)::int from public.profiles), 1, 'B sees only his own row');
update public.profiles set display_name = 'hacked' where user_id = '11111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.profiles where display_name = 'hacked'), 0, 'B cannot update A');
select is(public.handle_available('ALICE_1'), false, 'taken handle is reported');
select is(public.handle_available('bob'), true, 'own handle counts as available');
select is(public.handle_available('new_one'), true, 'free handle');

-- Anonymous users sync progress but have no social profile.
select pg_temp.act_as('33333333-3333-3333-3333-333333333333', true);
select throws_ok($$ insert into public.profiles (user_id, handle) values (auth.uid(), 'ghost') $$, '42501', null, 'anonymous user cannot create a profile');

-- Deleting the account removes the profile through the cascade.
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select lives_ok($$ select public.delete_my_account() $$, 'B deletes his account');
reset role;
select is((select count(*)::int from public.profiles where user_id = '22222222-2222-2222-2222-222222222222'), 0, 'profile is gone with the account');

select * from finish();
rollback;
