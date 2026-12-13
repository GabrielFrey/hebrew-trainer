-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated'),
  ('44444444-4444-4444-4444-444444444444', null, true, 'authenticated', 'authenticated');

create or replace function pg_temp.texts(word text) returns jsonb language sql as $$
  select jsonb_build_object('en', word, 'ru', word || ' ru', 'he', word || ' he', 'uk', word || ' uk', 'es', word || ' es', 'fr', word || ' fr');
$$;
select throws_ok(
  $$ insert into public.events (id, starts_at, ends_at, goal_xp, badge, title, body) values ('bad', now(), now() + interval '1 day', 10, '⭐', '{"en":"x"}', '{"en":"x"}') $$,
  '23514', null, 'an event needs texts in all six languages'
);
insert into public.events (id, starts_at, ends_at, goal_xp, badge, title, body) values
  ('sprint', now() - interval '1 hour', now() + interval '2 days', 30, '🔥', pg_temp.texts('Sprint'), pg_temp.texts('Earn 30 XP')),
  ('later', now() + interval '3 days', now() + interval '5 days', 10, '🌱', pg_temp.texts('Later'), pg_temp.texts('Soon')),
  ('old', now() - interval '30 days', now() - interval '20 days', 10, '🍂', pg_temp.texts('Old'), pg_temp.texts('Gone'));

create or replace function pg_temp.act_as(uid uuid, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text, true);
$$;

set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
select throws_ok($$ insert into public.events (id, starts_at, ends_at, goal_xp, badge, title, body) values ('x1', now(), now() + interval '1 day', 1, '⭐', '{}', '{}') $$, '42501', null, 'clients cannot add events');
select throws_ok($$ insert into public.user_badges (user_id, event_id) values (auth.uid(), 'sprint') $$, '42501', null, 'clients cannot give themselves badges');
select is(jsonb_array_length(public.events_current('ru')), 2, 'running and upcoming events are listed, old ones are not');
select is(public.events_current('ru') -> 0 ->> 'title', 'Sprint ru', 'texts come in the asked language');
select is(public.events_current('xx') -> 0 ->> 'title', 'Sprint', 'unknown language falls back to English');
select is(public.events_current() -> 1 ->> 'state', 'upcoming', 'a future event is upcoming');

insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l1', 1);
select is((public.events_current() -> 0 ->> 'progress')::int, 20, 'progress counts XP inside the window');
select is((public.events_current() -> 0 ->> 'earned')::boolean, false, 'no badge before the goal');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l2', 1);
select is(public.my_badges('he') -> 0 ->> 'title', 'Sprint he', 'reaching the goal earns the badge');
insert into public.progress_lessons (user_id, slug, score) values (auth.uid(), 'l3', 1);
select is((select count(*)::int from public.user_badges), 1, 'a badge is earned once');

select pg_temp.act_as('44444444-4444-4444-4444-444444444444', true);
select is(jsonb_array_length(public.my_badges()), 0, 'others do not see my badges');

select * from finish();
rollback;
