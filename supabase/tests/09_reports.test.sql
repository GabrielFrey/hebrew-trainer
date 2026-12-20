-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('91111111-1111-1111-1111-111111111111', 'ra@test.local', false, 'authenticated', 'authenticated'),
  ('92222222-2222-2222-2222-222222222222', 'rb@test.local', false, 'authenticated', 'authenticated'),
  ('93333333-3333-3333-3333-333333333333', 'rc@test.local', false, 'authenticated', 'authenticated'),
  ('94444444-4444-4444-4444-444444444444', null, true, 'authenticated', 'authenticated');
insert into public.profiles (user_id, handle, display_name) values
  ('91111111-1111-1111-1111-111111111111', 'rep_a', 'A'),
  ('92222222-2222-2222-2222-222222222222', 'rep_b', 'Rude name'),
  ('93333333-3333-3333-3333-333333333333', 'rep_c', 'C');

create or replace function pg_temp.act_as(uid uuid, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text, true);
$$;

set local role authenticated;

-- Reporting.
select pg_temp.act_as('91111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.report_user('REP_B', 'name') $$, 'a player can be reported, whatever the case of the nickname');
select lives_ok($$ select public.report_user('rep_b', 'name') $$, 'the same report again is accepted');
select lives_ok($$ select public.report_user('rep_b', 'abuse') $$, 'another reason is another report');
select throws_ok($$ select public.report_user('rep_b', 'boring') $$, '22023', 'report_bad_reason', 'unknown reason');
select throws_ok($$ select public.report_user('rep_b', null) $$, '22023', 'report_bad_reason', 'missing reason');
select throws_ok($$ select public.report_user('nobody_here', 'name') $$, 'P0002', 'friends_not_found', 'unknown nickname');
select throws_ok($$ select public.report_user('rep_a', 'name') $$, 'P0002', 'friends_not_found', 'not oneself');
select throws_ok($$ select * from public.reports $$, '42501', null, 'reports cannot be read');
select throws_ok($$ insert into public.reports (reporter, target, reason, target_handle) values (auth.uid(), '92222222-2222-2222-2222-222222222222', 'name', 'x') $$, '42501', null, 'nor written directly');
select pg_temp.act_as('94444444-4444-4444-4444-444444444444', true);
select throws_ok($$ select public.report_user('rep_b', 'name') $$, '42501', 'friends_need_account', 'a guest cannot report');

reset role;
select is((select count(*)::int from public.reports), 2, 'a repeated report is stored once');
select is((select target_name from public.reports where reason = 'name'), 'Rude name', 'the name at that moment is kept');

-- The daily limit.
insert into public.reports (reporter, target, reason, target_handle, status)
select '91111111-1111-1111-1111-111111111111', '93333333-3333-3333-3333-333333333333', 'other', 'rep_c', 'dismissed' from generate_series(1, 18);
set local role authenticated;
select pg_temp.act_as('91111111-1111-1111-1111-111111111111');
select throws_ok($$ select public.report_user('rep_c', 'name') $$, '54000', 'reports_too_many', 'the daily limit holds');
select lives_ok($$ select public.report_user('rep_b', 'name') $$, 'a repeat does not run into it');

-- The league: B first, A second, C last. A blocks B.
select pg_temp.act_as('92222222-2222-2222-2222-222222222222');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'a1', 1), (auth.uid(), 'a2', 1), (auth.uid(), 'a3', 1);
select pg_temp.act_as('91111111-1111-1111-1111-111111111111');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'a1', 1), (auth.uid(), 'a2', 1);
select pg_temp.act_as('93333333-3333-3333-3333-333333333333');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'a1', 1);

select pg_temp.act_as('91111111-1111-1111-1111-111111111111');
select is(jsonb_array_length(public.league_board() -> 'members'), 3, 'everyone is listed before a block');
select is(public.league_hidden_places(), '[]'::jsonb, 'and no place is hidden');
create temp table before_block on commit drop as select public.league_board() - 'members' as board;
select lives_ok($$ select public.friend_block('rep_b') $$, 'a league member who is not a friend can be blocked');
select is(
  (select array_agg(m ->> 'handle') from jsonb_array_elements(public.league_board() -> 'members') m),
  array['rep_a', 'rep_c'], 'the blocked member is gone from the board');
select is(
  (select array_agg(m ->> 'handle') from jsonb_array_elements(public.league_mine() -> 'members') m),
  array['rep_a', 'rep_c'], 'and from the call older builds use');
select is(public.league_hidden_places(), '[1]'::jsonb, 'the place they hold is reported');
select is(public.league_board() - 'members', (select board from before_block), 'tier and zones do not change');
select lives_ok($$ select public.report_user('rep_b', 'abuse') $$, 'a blocked player can still be reported');

select pg_temp.act_as('92222222-2222-2222-2222-222222222222');
select is(jsonb_array_length(public.league_board() -> 'members'), 3, 'the blocked member notices nothing');

select pg_temp.act_as('91111111-1111-1111-1111-111111111111');
select public.friend_unblock('rep_b');
select is(jsonb_array_length(public.league_board() -> 'members'), 3, 'unblocking brings them back');

-- Deleting an account.
reset role;
delete from auth.users where id = '91111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.reports where target = '92222222-2222-2222-2222-222222222222' and reporter is null), 2, 'a report outlives its sender');

select * from finish();
rollback;
