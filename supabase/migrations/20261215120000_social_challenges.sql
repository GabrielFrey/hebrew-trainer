-- Stage 5: challenges between friends. One friend proposes 1, 3 or 7 days; once the other accepts,
-- whoever earns more server XP in that window wins. Scores come from the XP ledger, so they cannot be typed in.

create index if not exists xp_events_user_time on public.xp_events (user_id, created_at) where weekly;

create table public.challenges (
  id bigint generated always as identity primary key,
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  days smallint not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  starts_at timestamptz,
  ends_at timestamptz,
  winner uuid,
  from_xp integer,
  to_xp integer,
  finished_at timestamptz,
  constraint challenges_not_self check (from_user <> to_user),
  constraint challenges_days check (days in (1, 3, 7)),
  constraint challenges_status check (status in ('pending', 'active', 'finished', 'declined', 'cancelled', 'expired'))
);
-- One open challenge per pair at a time.
create unique index challenges_open_pair on public.challenges (least(from_user, to_user), greatest(from_user, to_user))
  where status in ('pending', 'active');
create index challenges_from on public.challenges (from_user, created_at desc);
create index challenges_to on public.challenges (to_user, created_at desc);
create index challenges_due on public.challenges (ends_at) where status = 'active';

alter table public.challenges enable row level security;
revoke all on public.challenges from anon, authenticated;

create or replace function public.challenge_limits()
returns table (max_open int, pending_days int)
language sql
immutable
set search_path = ''
as $$ select 5, 3 $$;

create or replace function public.challenge_xp(p_user uuid, p_from timestamptz, p_to timestamptz)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount), 0)::int from public.xp_events
  where user_id = p_user and weekly and created_at >= p_from and created_at < p_to;
$$;

create or replace function public.challenge_friend(p_me uuid, p_handle text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id
  from public.profiles p
  join public.friend_links l
    on least(l.requester, l.addressee) = least(p_me, p.user_id)
   and greatest(l.requester, l.addressee) = greatest(p_me, p.user_id)
   and l.status = 'accepted'
  where lower(p.handle::text) = lower(trim(p_handle)) and p.user_id <> p_me;
$$;

-- Send a challenge to a friend.
create or replace function public.challenge_send(p_handle text, p_days int)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  them uuid := public.challenge_friend(me, p_handle);
  new_id bigint;
begin
  if them is null then
    raise exception 'challenge_not_friend' using errcode = 'P0002';
  end if;
  if p_days not in (1, 3, 7) then
    raise exception 'challenge_days' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.challenges
    where least(from_user, to_user) = least(me, them) and greatest(from_user, to_user) = greatest(me, them)
      and status in ('pending', 'active')
  ) then
    raise exception 'challenge_exists' using errcode = '23505';
  end if;
  if (select count(*) from public.challenges where (from_user = me or to_user = me) and status in ('pending', 'active'))
     >= (select max_open from public.challenge_limits()) then
    raise exception 'challenge_too_many' using errcode = '54000';
  end if;
  insert into public.challenges (from_user, to_user, days) values (me, them, p_days) returning id into new_id;
  return new_id;
end;
$$;

-- Accept or decline a challenge sent to me. Accepting starts the clock.
create or replace function public.challenge_respond(p_id bigint, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
begin
  if p_accept then
    if (select count(*) from public.challenges where (from_user = me or to_user = me) and status = 'active')
       >= (select max_open from public.challenge_limits()) then
      raise exception 'challenge_too_many' using errcode = '54000';
    end if;
    update public.challenges
    set status = 'active', starts_at = now(), ends_at = now() + make_interval(days => days)
    where id = p_id and to_user = me and status = 'pending';
  else
    update public.challenges set status = 'declined', finished_at = now()
    where id = p_id and to_user = me and status = 'pending';
  end if;
  if not found then
    raise exception 'challenge_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- Take back a challenge I sent that is still waiting.
create or replace function public.challenge_cancel(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
begin
  update public.challenges set status = 'cancelled', finished_at = now()
  where id = p_id and from_user = me and status = 'pending';
end;
$$;

-- Settle finished challenges and drop requests nobody answered. Idempotent; run by pg_cron.
create or replace function public.challenge_finish_due(p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  a int;
  b int;
  done int := 0;
begin
  for c in select * from public.challenges where status = 'active' and ends_at <= p_now order by id for update skip locked loop
    a := public.challenge_xp(c.from_user, c.starts_at, c.ends_at);
    b := public.challenge_xp(c.to_user, c.starts_at, c.ends_at);
    update public.challenges
    set status = 'finished', finished_at = p_now, from_xp = a, to_xp = b,
        winner = case when a > b then c.from_user when b > a then c.to_user end
    where id = c.id;
    done := done + 1;
  end loop;
  update public.challenges set status = 'expired', finished_at = p_now
  where status = 'pending' and created_at + make_interval(days => (select pending_days from public.challenge_limits())) <= p_now;
  return done;
end;
$$;

-- Unfriending or blocking ends any open challenge between the two.
create or replace function public.challenge_end_on_unfriend()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.challenges set status = 'cancelled', finished_at = now()
  where status in ('pending', 'active')
    and least(from_user, to_user) = least(old.requester, old.addressee)
    and greatest(from_user, to_user) = greatest(old.requester, old.addressee);
  return null;
end;
$$;

create trigger friend_links_end_challenges
  after delete on public.friend_links
  for each row execute function public.challenge_end_on_unfriend();

-- My challenges: open ones and those that ended in the last 14 days, with live scores.
create or replace function public.challenge_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id,
      'sent', c.from_user = me,
      'handle', p.handle::text,
      'display_name', p.display_name,
      'avatar', p.avatar,
      'days', c.days,
      'status', c.status,
      'created_at', c.created_at,
      'ends_at', c.ends_at,
      'my_xp', case
        when c.status = 'finished' then case when c.from_user = me then c.from_xp else c.to_xp end
        when c.status = 'active' then public.challenge_xp(me, c.starts_at, c.ends_at)
      end,
      'their_xp', case
        when c.status = 'finished' then case when c.from_user = me then c.to_xp else c.from_xp end
        when c.status = 'active' then public.challenge_xp(case when c.from_user = me then c.to_user else c.from_user end, c.starts_at, c.ends_at)
      end,
      'result', case
        when c.status <> 'finished' then null
        when c.winner is null then 'draw'
        when c.winner = me then 'won'
        else 'lost'
      end
    ) order by (c.status in ('pending', 'active')) desc, coalesce(c.finished_at, c.created_at) desc)
    from public.challenges c
    join public.profiles p on p.user_id = case when c.from_user = me then c.to_user else c.from_user end
    where (c.from_user = me or c.to_user = me)
      and (c.status in ('pending', 'active') or c.finished_at > now() - interval '14 days')
      and c.status not in ('cancelled')
  ), '[]'::jsonb);
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('biti-challenges-finish', '*/10 * * * *', 'select public.challenge_finish_due()');
  end if;
end;
$$;

revoke all on function public.challenge_limits() from public, anon, authenticated;
revoke all on function public.challenge_xp(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.challenge_friend(uuid, text) from public, anon, authenticated;
revoke all on function public.challenge_finish_due(timestamptz) from public, anon, authenticated;
revoke all on function public.challenge_end_on_unfriend() from public, anon, authenticated;

revoke all on function public.challenge_send(text, int) from public, anon;
revoke all on function public.challenge_respond(bigint, boolean) from public, anon;
revoke all on function public.challenge_cancel(bigint) from public, anon;
revoke all on function public.challenge_list() from public, anon;
grant execute on function public.challenge_send(text, int) to authenticated;
grant execute on function public.challenge_respond(bigint, boolean) to authenticated;
grant execute on function public.challenge_cancel(bigint) to authenticated;
grant execute on function public.challenge_list() to authenticated;
