-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', false, 'authenticated', 'authenticated'),
  ('44444444-4444-4444-4444-444444444444', null, true, 'authenticated', 'authenticated');
insert into public.profiles (user_id, handle) values
  ('11111111-1111-1111-1111-111111111111', 'alice'),
  ('22222222-2222-2222-2222-222222222222', 'bob');

create or replace function pg_temp.act_as(uid uuid, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text, true);
$$;
create or replace function pg_temp.outbox(uid uuid) returns text language sql as $$
  select coalesce(string_agg(kind, ',' order by id), '') from public.push_outbox where user_id = uid;
$$;

set local role authenticated;
select pg_temp.act_as('44444444-4444-4444-4444-444444444444', true);
select throws_ok($$ select public.push_register(repeat('ab', 32), 'ru') $$, '42501', 'push_need_account', 'anonymous users get no push');

-- Bob registers a phone; Alice does not.
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select throws_ok($$ select public.push_register('not-a-token', 'ru') $$, '23514', null, 'tokens must look like APNs tokens');
select lives_ok($$ select public.push_register(repeat('AB', 32), 'ru') $$, 'B registers his phone');
select is((public.push_settings_get() ->> 'devices')::int, 1, 'settings show one device');
select throws_ok($$ select count(*) from public.push_devices $$, '42501', null, 'device table is not readable');
select throws_ok($$ select public.push_claim() $$, '42501', null, 'only the sender can claim the queue');

-- Social events queue notifications for people with a phone.
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select public.friend_request('bob');
reset role;
select is(pg_temp.outbox('22222222-2222-2222-2222-222222222222'), 'friend_request', 'B is told about the request');
set local role authenticated;
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select public.friend_respond('alice', true);
reset role;
select is(pg_temp.outbox('11111111-1111-1111-1111-111111111111'), '', 'A has no phone, nothing is queued for her');
set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select public.challenge_send('bob', 1);
reset role;
select is(pg_temp.outbox('22222222-2222-2222-2222-222222222222'), 'friend_request,challenge_new', 'B is told about the challenge');
select is((select args ->> 'handle' from public.push_outbox where kind = 'challenge_new'), 'alice', 'the text names the sender');

-- Switching a kind off stops it.
set local role authenticated;
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select public.push_settings_set(true, false, true, true);
select is((public.push_settings_get() ->> 'challenges')::boolean, false, 'setting saved');
select public.challenge_respond((public.challenge_list() -> 0 ->> 'id')::bigint, false);
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select public.challenge_send('bob', 3);
reset role;
select is(pg_temp.outbox('22222222-2222-2222-2222-222222222222'), 'friend_request,challenge_new', 'no challenge push once switched off');

-- The sender claims, sends, and forgets dead tokens.
set local role service_role;
select is(jsonb_array_length(public.push_claim(10)), 2, 'sender claims the queue');
select is((select max(attempts)::int from public.push_outbox), 1, 'claiming counts an attempt');
select public.push_done(array(select id from public.push_outbox), '{}'::jsonb, array[repeat('ab', 32)]);
reset role;
select is((select count(*)::int from public.push_outbox where sent_at is null), 0, 'sent records are closed');
select is((select count(*)::int from public.push_devices), 0, 'a dead token is removed');

select * from finish();
rollback;
