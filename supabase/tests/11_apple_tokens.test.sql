-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', false, 'authenticated', 'authenticated');

select has_table('public', 'apple_tokens', 'the token table exists');
select is((select relrowsecurity from pg_class where oid = 'public.apple_tokens'::regclass), true, 'row level security is on');

set local role service_role;
select lives_ok($$ insert into public.apple_tokens (user_id, refresh_token) values ('11111111-1111-1111-1111-111111111111', 'r.token') $$, 'the server function can store a token');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text, true);
select throws_ok($$ select count(*) from public.apple_tokens $$, '42501', null, 'a user cannot read tokens, even their own');
select throws_ok($$ insert into public.apple_tokens (user_id, refresh_token) values ('11111111-1111-1111-1111-111111111111', 'x') $$, '42501', null, 'a user cannot write tokens');
reset role;

delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.apple_tokens), 0, 'the token goes with the account');

select * from finish();
rollback;
