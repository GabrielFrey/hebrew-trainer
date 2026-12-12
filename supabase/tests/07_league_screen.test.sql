-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('71111111-1111-1111-1111-111111111111', 'la@test.local', false, 'authenticated', 'authenticated'),
  ('72222222-2222-2222-2222-222222222222', 'lb@test.local', false, 'authenticated', 'authenticated'),
  ('73333333-3333-3333-3333-333333333333', 'lc@test.local', false, 'authenticated', 'authenticated');
insert into public.profiles (user_id, handle, course_id) values
  ('71111111-1111-1111-1111-111111111111', 'lea', 'he-ru'),
  ('72222222-2222-2222-2222-222222222222', 'leb', 'he-fr');

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', false)::text, true);
$$;

set local role authenticated;

-- The owner writes the stage; the format is checked; nobody else can.
select pg_temp.act_as('71111111-1111-1111-1111-111111111111');
update public.profiles set stage = 'beginner' where user_id = auth.uid();
select is((select stage from public.profiles where user_id = auth.uid()), 'beginner', 'the owner writes the stage');
select throws_ok($$ update public.profiles set stage = 'Bad Stage!' where user_id = auth.uid() $$, '23514', null, 'the stage format is checked');
update public.profiles set stage = 'upper' where user_id = '72222222-2222-2222-2222-222222222222';
select pg_temp.act_as('72222222-2222-2222-2222-222222222222');
select is((select stage from public.profiles where user_id = auth.uid()), null, 'another user cannot write it');
select throws_ok($$ update public.profiles set league_tier = 8 where user_id = auth.uid() $$, '42501', null, 'the tier stays server-only');

-- Both earn XP and land in one group; the board shows course and stage, the old call is unchanged.
update public.profiles set stage = 'elementary' where user_id = auth.uid();
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'b1', 1);
select pg_temp.act_as('71111111-1111-1111-1111-111111111111');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'a1', 1), (auth.uid(), 'a2', 1);

select is((public.league_board() ->> 'joined')::boolean, true, 'the board sees the group');
select is(jsonb_array_length(public.league_board() -> 'members'), 2, 'both members are listed');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.league_board() -> 'members' -> 0) k),
  array['avatar', 'course_id', 'display_name', 'handle', 'me', 'stage', 'xp'],
  'board members carry public fields plus course and stage'
);
select is(public.league_board() -> 'members' -> 1 ->> 'course_id', 'he-fr', 'course of the other member');
select is(public.league_board() -> 'members' -> 1 ->> 'stage', 'elementary', 'stage of the other member');
select is(
  public.league_board() - 'members',
  public.league_mine() - 'members',
  'everything but the members matches league_mine'
);

-- No profile, no board.
select pg_temp.act_as('73333333-3333-3333-3333-333333333333');
select throws_ok($$ select public.league_board() $$, 'P0002', 'friends_need_profile', 'the board needs a profile');

select * from finish();
rollback;
