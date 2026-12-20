-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('a1111111-1111-1111-1111-111111111111', 'na@test.local', false, 'authenticated', 'authenticated'),
  ('a2222222-2222-2222-2222-222222222222', 'nb@test.local', false, 'authenticated', 'authenticated');

-- The same cases run against the app's copy in packages/grading/test/name-filter.test.ts.
select is(
  (select coalesce(array_agg(n), '{}') from unnest(array[
    'fuck', 'FUCK you', 'f.u.c.k', 'f u c k', 'fuuuuck', 'fück', 'ｆｕｃｋ', 'sh1t', 'a$$hole', 'big_bitch_99',
    'n1gger', 'cyka', 'suka', 'Сука', 'сyкa', 'пизда', 'Блядь', 'х у й', 'хуй', 'нахуй',
    'Eбaть', 'еб@нутый', 'Пидорас', 'п1зда', 'п1дор', 'підарас', 'їбанутий', 'курва', 'שרמוטה', 'שַׁרְמוּטָה', 'בן זונה',
    'בן-זונה', 'כוס אמק', 'Hitler', 'Гитлер', 'nazi', 'Nazi_88', 'hijo de puta', 'enculé', 'p0rn', '5h1t'
  ]) n where not public.name_blocked(n)), '{}'::text[], 'offensive names are caught, also spelled around');
select is(
  (select coalesce(array_agg(n), '{}') from unnest(array[
    '', 'Anna', 'Bob', 'Dick', 'Huy Nguyen', 'Scunthorpe', 'Nigeria', 'Niger', 'Cockburn', 'Ashole',
    'Essex', 'Slutsky', 'Ибадулла', 'Ібадулла', 'Ibanez', 'Глеб Андреев', 'Глеб Аникин', 'Наталья', 'Себастьян', 'Хуан',
    'Жанна', 'Оксана', 'Шишкин', 'Мандарин', 'Страхов', 'Володимир', 'Кука', 'Сукачёв', 'Psukim', 'Yosuka',
    'כוס קפה', 'זיו', 'נועה', 'שרה', 'משה כהן', 'Anna_2001', 'user_1488', 'J R R Tolkien', 'Лео 13', 'María',
    'José', 'François', 'Nazira', 'Assaf', 'Pushkin', 'Mishiko', 'Shira', 'Biti', 'learner4', 'Kate 3',
    'Херсон', 'Дебора', 'Ібатуллін'
  ]) n where public.name_blocked(n)), '{}'::text[], 'ordinary names pass');
select is(public.name_blocked(null), false, 'no name is fine');

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', false)::text, true);
$$;
-- A profile saved before the filter existed.
alter table public.profiles disable trigger profiles_before_write;
insert into public.profiles (user_id, handle, display_name) values ('a2222222-2222-2222-2222-222222222222', 'old_shit', 'Suka');
alter table public.profiles enable trigger profiles_before_write;

set local role authenticated;
select pg_temp.act_as('a1111111-1111-1111-1111-111111111111');
select throws_ok($$ insert into public.profiles (user_id, handle) values (auth.uid(), 'fuck_you') $$, '23514', 'name_not_allowed', 'an offensive nickname is refused');
select throws_ok($$ insert into public.profiles (user_id, handle, display_name) values (auth.uid(), 'nice_one', 'Сука') $$, '23514', 'name_not_allowed', 'an offensive name is refused');
select lives_ok($$ insert into public.profiles (user_id, handle, display_name) values (auth.uid(), 'nice_one', 'Анна') $$, 'an ordinary profile is saved');
select throws_ok($$ update public.profiles set display_name = 'sh1t' where user_id = auth.uid() $$, '23514', 'name_not_allowed', 'a rename is checked');
select throws_ok($$ update public.profiles set handle = 'Nice_Bitch' where user_id = auth.uid() $$, '23514', 'name_not_allowed', 'a new nickname is checked');
select lives_ok($$ update public.profiles set display_name = '' where user_id = auth.uid() $$, 'the name can be empty');
select throws_ok($$ update public.profiles set handle = 'admin' where user_id = auth.uid() $$, '23514', 'handle_reserved', 'reserved nicknames still are');
select is(public.handle_available('b1tch'), false, 'an offensive nickname is not offered');
select is(public.handle_available('free_name'), true, 'an ordinary one is');

select pg_temp.act_as('a2222222-2222-2222-2222-222222222222');
select lives_ok($$ update public.profiles set stage = 'beginner', avatar = 'crown' where user_id = auth.uid() $$, 'an older profile keeps saving other fields');
select lives_ok($$ update public.profiles set handle = 'old_shit', display_name = 'Suka' where user_id = auth.uid() $$, 'also when the form sends the same names again');
select lives_ok($$ update public.profiles set handle = 'better', display_name = 'Olga' where user_id = auth.uid() $$, 'and can be renamed');

select * from finish();
rollback;
