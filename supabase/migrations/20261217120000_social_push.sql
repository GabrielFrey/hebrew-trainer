-- Stage 7: push notifications for social events, sent straight to APNs by the Edge Function `push-send`.
-- Database triggers put a short record into `push_outbox`; a pg_cron job wakes the function every minute;
-- the function writes the text in the device's language and marks the record sent.
-- Daily study reminders stay local on the phone (lib/notifications.ts) and do not use this.

create extension if not exists pg_net with schema extensions;

create table public.push_devices (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  lang text not null default 'en',
  -- true for builds signed for development (Xcode debug): they use the APNs sandbox.
  sandbox boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint push_devices_token check (token ~ '^[0-9a-f]{64,200}$'),
  constraint push_devices_lang check (lang in ('en', 'ru', 'he', 'uk', 'es', 'fr'))
);
create index push_devices_user on public.push_devices (user_id);

create table public.push_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  friends boolean not null default true,
  challenges boolean not null default true,
  leagues boolean not null default true,
  events boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  args jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  attempts integer not null default 0,
  error text,
  constraint push_outbox_kind check (kind in ('friend_request', 'friend_accepted', 'challenge_new', 'challenge_accepted', 'challenge_result', 'league_result', 'badge'))
);
create index push_outbox_unsent on public.push_outbox (created_at) where sent_at is null;

alter table public.push_devices enable row level security;
alter table public.push_settings enable row level security;
alter table public.push_outbox enable row level security;
revoke all on public.push_devices from anon, authenticated;
revoke all on public.push_settings from anon, authenticated;
revoke all on public.push_outbox from anon, authenticated;

-- ---------- What the app calls ----------

-- Save this phone's APNs token for the caller. A token moves to whoever signs in on the phone last.
create or replace function public.push_register(p_token text, p_lang text, p_sandbox boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not public.is_registered() then
    raise exception 'push_need_account' using errcode = '42501';
  end if;
  insert into public.push_devices (token, user_id, lang, sandbox)
  values (lower(p_token), me, case when p_lang in ('en', 'ru', 'he', 'uk', 'es', 'fr') then p_lang else 'en' end, coalesce(p_sandbox, false))
  on conflict (token) do update set user_id = excluded.user_id, lang = excluded.lang, sandbox = excluded.sandbox, updated_at = now();
  insert into public.push_settings (user_id) values (me) on conflict do nothing;
end;
$$;

create or replace function public.push_unregister(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$ delete from public.push_devices where token = lower(p_token) and user_id = auth.uid(); $$;

create or replace function public.push_settings_get()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('friends', friends, 'challenges', challenges, 'leagues', leagues, 'events', events)
     from public.push_settings where user_id = auth.uid()),
    jsonb_build_object('friends', true, 'challenges', true, 'leagues', true, 'events', true)
  ) || jsonb_build_object('devices', (select count(*) from public.push_devices where user_id = auth.uid()));
$$;

create or replace function public.push_settings_set(p_friends boolean, p_challenges boolean, p_leagues boolean, p_events boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_registered() then
    raise exception 'push_need_account' using errcode = '42501';
  end if;
  insert into public.push_settings (user_id, friends, challenges, leagues, events)
  values (auth.uid(), p_friends, p_challenges, p_leagues, p_events)
  on conflict (user_id) do update
  set friends = excluded.friends, challenges = excluded.challenges, leagues = excluded.leagues, events = excluded.events, updated_at = now();
end;
$$;

-- ---------- Queue ----------

-- Queue a notification if the person has a phone registered and that kind switched on.
create or replace function public.push_enqueue(p_user uuid, p_kind text, p_args jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.push_settings;
  allowed boolean;
begin
  if not exists (select 1 from public.push_devices where user_id = p_user) then
    return;
  end if;
  select * into s from public.push_settings where user_id = p_user;
  allowed := case
    when p_kind like 'friend_%' then coalesce(s.friends, true)
    when p_kind like 'challenge_%' then coalesce(s.challenges, true)
    when p_kind = 'league_result' then coalesce(s.leagues, true)
    when p_kind = 'badge' then coalesce(s.events, true)
    else false
  end;
  if allowed then
    insert into public.push_outbox (user_id, kind, args) values (p_user, p_kind, coalesce(p_args, '{}'::jsonb));
  end if;
end;
$$;

create or replace function public.push_handle(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select handle::text from public.profiles where user_id = p_user $$;

create or replace function public.push_on_friend_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform public.push_enqueue(new.addressee, 'friend_request', jsonb_build_object('handle', public.push_handle(new.requester)));
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform public.push_enqueue(new.requester, 'friend_accepted', jsonb_build_object('handle', public.push_handle(new.addressee)));
  end if;
  return null;
end;
$$;

create trigger friend_links_push
  after insert or update on public.friend_links
  for each row execute function public.push_on_friend_link();

create or replace function public.push_on_challenge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.push_enqueue(new.to_user, 'challenge_new', jsonb_build_object('handle', public.push_handle(new.from_user), 'days', new.days));
  elsif old.status = 'pending' and new.status = 'active' then
    perform public.push_enqueue(new.from_user, 'challenge_accepted', jsonb_build_object('handle', public.push_handle(new.to_user), 'days', new.days));
  elsif old.status = 'active' and new.status = 'finished' then
    perform public.push_enqueue(new.from_user, 'challenge_result', jsonb_build_object(
      'handle', public.push_handle(new.to_user),
      'result', case when new.winner is null then 'draw' when new.winner = new.from_user then 'won' else 'lost' end));
    perform public.push_enqueue(new.to_user, 'challenge_result', jsonb_build_object(
      'handle', public.push_handle(new.from_user),
      'result', case when new.winner is null then 'draw' when new.winner = new.to_user then 'won' else 'lost' end));
  end if;
  return null;
end;
$$;

create trigger challenges_push
  after insert or update on public.challenges
  for each row execute function public.push_on_challenge();

create or replace function public.push_on_league_result()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.result is null and new.result is not null then
    perform public.push_enqueue(new.user_id, 'league_result', jsonb_build_object(
      'result', new.result,
      'rank', new.rank,
      'tier', least(8, greatest(1, new.tier + case new.result when 'up' then 1 when 'down' then -1 else 0 end))));
  end if;
  return null;
end;
$$;

create trigger league_members_push
  after update on public.league_members
  for each row execute function public.push_on_league_result();

create or replace function public.push_on_badge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.push_enqueue(new.user_id, 'badge', jsonb_build_object('event_id', new.event_id));
  return null;
end;
$$;

create trigger user_badges_push
  after insert on public.user_badges
  for each row execute function public.push_on_badge();

-- ---------- Sender side (service role only) ----------

-- Hand out up to p_limit unsent records with the devices and, for badges, the event texts. Each record is
-- tried at most 5 times and dropped after a day, so a broken key never piles up a backlog.
create or replace function public.push_claim(p_limit int default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  batch jsonb;
begin
  update public.push_outbox set sent_at = now(), error = coalesce(error, 'dropped')
  where sent_at is null and (attempts >= 5 or created_at < now() - interval '1 day');
  with picked as (
    select o.id from public.push_outbox o
    where o.sent_at is null
    order by o.created_at
    limit p_limit
    for update skip locked
  ), bumped as (
    update public.push_outbox o set attempts = o.attempts + 1
    from picked where o.id = picked.id
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id,
    'kind', b.kind,
    'args', b.args || case when b.kind = 'badge' then (
      select jsonb_build_object('title', e.title, 'badge', e.badge) from public.events e where e.id = b.args ->> 'event_id'
    ) else '{}'::jsonb end,
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object('token', d.token, 'lang', d.lang, 'sandbox', d.sandbox))
      from public.push_devices d where d.user_id = b.user_id
    ), '[]'::jsonb)
  )), '[]'::jsonb) into batch
  from bumped b;
  return batch;
end;
$$;

-- Mark records sent (or failed) and forget tokens APNs says are dead.
create or replace function public.push_done(p_sent bigint[], p_failed jsonb, p_dead_tokens text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.push_outbox set sent_at = now(), error = null where id = any (coalesce(p_sent, '{}'));
  update public.push_outbox o set error = f.value
  from jsonb_each_text(coalesce(p_failed, '{}'::jsonb)) f
  where o.id = f.key::bigint;
  delete from public.push_devices where token = any (coalesce(p_dead_tokens, '{}'));
end;
$$;

-- Wake the sender when there is something to send. The URL and the shared secret live in Vault
-- (names push_send_url and push_cron_secret, see docs/social-plan.md); without them this does nothing.
create or replace function public.push_kick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text;
  secret text;
begin
  if not exists (select 1 from public.push_outbox where sent_at is null) then
    return;
  end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'push_send_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'push_cron_secret';
  if url is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-biti-cron', secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('biti-push-kick', '* * * * *', 'select public.push_kick()');
  end if;
end;
$$;

revoke all on function public.push_enqueue(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.push_handle(uuid) from public, anon, authenticated;
revoke all on function public.push_on_friend_link() from public, anon, authenticated;
revoke all on function public.push_on_challenge() from public, anon, authenticated;
revoke all on function public.push_on_league_result() from public, anon, authenticated;
revoke all on function public.push_on_badge() from public, anon, authenticated;
revoke all on function public.push_kick() from public, anon, authenticated;
revoke all on function public.push_claim(int) from public, anon, authenticated;
revoke all on function public.push_done(bigint[], jsonb, text[]) from public, anon, authenticated;
grant execute on function public.push_claim(int) to service_role;
grant execute on function public.push_done(bigint[], jsonb, text[]) to service_role;

revoke all on function public.push_register(text, text, boolean) from public, anon;
revoke all on function public.push_unregister(text) from public, anon;
revoke all on function public.push_settings_get() from public, anon;
revoke all on function public.push_settings_set(boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.push_register(text, text, boolean) to authenticated;
grant execute on function public.push_unregister(text) to authenticated;
grant execute on function public.push_settings_get() to authenticated;
grant execute on function public.push_settings_set(boolean, boolean, boolean, boolean) to authenticated;
