-- Stage 2: friends. Requests, accepted friendships and blocks.
-- Clients never touch these tables directly: every change goes through the functions below, which
-- check registration, blocks and limits. A friend sees only a nickname, name, avatar, league, streak
-- and weekly XP (weekly XP arrives with the XP ledger in stage 3; until then it is null).

create table public.friend_links (
  requester uuid not null references auth.users (id) on delete cascade,
  addressee uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (requester, addressee),
  constraint friend_links_not_self check (requester <> addressee),
  constraint friend_links_status check (status in ('pending', 'accepted'))
);
-- One link per pair, whoever asked first.
create unique index friend_links_pair on public.friend_links (least(requester, addressee), greatest(requester, addressee));
create index friend_links_addressee on public.friend_links (addressee);

create table public.friend_blocks (
  blocker uuid not null references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  constraint friend_blocks_not_self check (blocker <> blocked)
);
create index friend_blocks_blocked on public.friend_blocks (blocked);

alter table public.friend_links enable row level security;
alter table public.friend_blocks enable row level security;
revoke all on public.friend_links from anon, authenticated;
revoke all on public.friend_blocks from anon, authenticated;
grant select on public.friend_links to authenticated;
grant select on public.friend_blocks to authenticated;

create policy friend_links_own on public.friend_links
  for select to authenticated
  using (requester = auth.uid() or addressee = auth.uid());

-- The person who was blocked does not learn about it.
create policy friend_blocks_own on public.friend_blocks
  for select to authenticated
  using (blocker = auth.uid());

-- Limits keep a single account from flooding others with requests.
create or replace function public.friend_limits()
returns table (max_friends int, max_outgoing int)
language sql
immutable
set search_path = ''
as $$ select 200, 30 $$;

-- The caller's user id, only for a registered account with a profile; otherwise an error the app maps.
create or replace function public.friend_me()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not public.is_registered() then
    raise exception 'friends_need_account' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where user_id = me) then
    raise exception 'friends_need_profile' using errcode = 'P0002';
  end if;
  return me;
end;
$$;

-- Exact nickname, case-insensitive; null when there is no such profile or a block stands either way.
create or replace function public.friend_target(p_me uuid, p_handle text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id
  from public.profiles p
  where lower(p.handle::text) = lower(trim(p_handle))
    and p.user_id <> p_me
    and not exists (
      select 1 from public.friend_blocks b
      where (b.blocker = p_me and b.blocked = p.user_id) or (b.blocker = p.user_id and b.blocked = p_me)
    );
$$;

-- Streak as the app counts it: alive when the last active day is today or yesterday in the
-- learner's time zone, or the day before when a freeze is saved.
create or replace function public.friend_streak(p_user uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when (pp.streak ->> 'last_day') is null then 0
      when (pp.streak ->> 'last_day')::date >= (now() at time zone pr.time_zone)::date - 1 then coalesce((pp.streak ->> 'count')::int, 0)
      when (pp.streak ->> 'last_day')::date >= (now() at time zone pr.time_zone)::date - 2
        and coalesce((pp.streak ->> 'freezes')::int, 0) > 0 then coalesce((pp.streak ->> 'count')::int, 0)
      else 0
    end
    from public.progress_profile pp
    join public.profiles pr on pr.user_id = pp.user_id
    where pp.user_id = p_user
      and (pp.streak ->> 'last_day') ~ '^\d{4}-\d{2}-\d{2}$'
  ), 0);
$$;

-- The card another learner may see.
create or replace function public.friend_card(p_me uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'handle', p.handle::text,
    'display_name', p.display_name,
    'avatar', p.avatar,
    'league_tier', p.league_tier,
    'streak', public.friend_streak(p.user_id),
    'weekly_xp', null,
    'state', case
      when l.status = 'accepted' then 'friend'
      when l.status = 'pending' and l.requester = p_me then 'outgoing'
      when l.status = 'pending' then 'incoming'
      else 'none'
    end
  )
  from public.profiles p
  left join public.friend_links l
    on least(l.requester, l.addressee) = least(p_me, p.user_id)
   and greatest(l.requester, l.addressee) = greatest(p_me, p.user_id)
  where p.user_id = p_user;
$$;

-- Find one learner by exact nickname. No partial search: nobody can list all users.
create or replace function public.friend_find(p_handle text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  them uuid := public.friend_target(me, p_handle);
begin
  if them is null then
    return null;
  end if;
  return public.friend_card(me, them);
end;
$$;

-- Ask to be friends. If they already asked us, this accepts. Returns the new card.
create or replace function public.friend_request(p_handle text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  them uuid := public.friend_target(me, p_handle);
  link public.friend_links;
begin
  if them is null then
    raise exception 'friends_not_found' using errcode = 'P0002';
  end if;
  select * into link from public.friend_links
  where least(requester, addressee) = least(me, them) and greatest(requester, addressee) = greatest(me, them);
  if found then
    if link.status = 'pending' and link.addressee = me then
      update public.friend_links set status = 'accepted', responded_at = now()
      where requester = link.requester and addressee = link.addressee;
    end if;
    return public.friend_card(me, them);
  end if;
  if (select count(*) from public.friend_links where requester = me and status = 'pending') >= (select max_outgoing from public.friend_limits()) then
    raise exception 'friends_too_many_requests' using errcode = '54000';
  end if;
  if (select count(*) from public.friend_links where (requester = me or addressee = me) and status = 'accepted') >= (select max_friends from public.friend_limits()) then
    raise exception 'friends_too_many' using errcode = '54000';
  end if;
  insert into public.friend_links (requester, addressee) values (me, them);
  return public.friend_card(me, them);
end;
$$;

-- Accept or decline a request that came to us.
create or replace function public.friend_respond(p_handle text, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  them uuid := public.friend_target(me, p_handle);
begin
  if them is null then
    raise exception 'friends_not_found' using errcode = 'P0002';
  end if;
  if p_accept then
    if (select count(*) from public.friend_links where (requester = me or addressee = me) and status = 'accepted') >= (select max_friends from public.friend_limits()) then
      raise exception 'friends_too_many' using errcode = '54000';
    end if;
    update public.friend_links set status = 'accepted', responded_at = now()
    where requester = them and addressee = me and status = 'pending';
  else
    delete from public.friend_links where requester = them and addressee = me and status = 'pending';
  end if;
  return public.friend_card(me, them);
end;
$$;

-- Remove a friend, or take back our own request. Works on a blocked pair too.
create or replace function public.friend_remove(p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  them uuid;
begin
  select user_id into them from public.profiles where lower(handle::text) = lower(trim(p_handle)) and user_id <> me;
  if them is null then
    return;
  end if;
  delete from public.friend_links
  where least(requester, addressee) = least(me, them) and greatest(requester, addressee) = greatest(me, them);
end;
$$;

-- Block: ends any link, hides each from the other in search and requests.
create or replace function public.friend_block(p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
  them uuid;
begin
  select user_id into them from public.profiles where lower(handle::text) = lower(trim(p_handle)) and user_id <> me;
  if them is null then
    raise exception 'friends_not_found' using errcode = 'P0002';
  end if;
  delete from public.friend_links
  where least(requester, addressee) = least(me, them) and greatest(requester, addressee) = greatest(me, them);
  insert into public.friend_blocks (blocker, blocked) values (me, them) on conflict do nothing;
end;
$$;

create or replace function public.friend_unblock(p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
begin
  delete from public.friend_blocks b
  using public.profiles p
  where b.blocker = me and b.blocked = p.user_id and lower(p.handle::text) = lower(trim(p_handle));
end;
$$;

-- Everyone in the caller's circle: friends, requests both ways, and people the caller blocked.
create or replace function public.friend_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := public.friend_me();
begin
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(public.friend_card(me, case when l.requester = me then l.addressee else l.requester end) order by l.status, l.created_at desc)
      from public.friend_links l
      where l.requester = me or l.addressee = me
    ), '[]'::jsonb),
    'blocked', coalesce((
      select jsonb_agg(jsonb_build_object('handle', p.handle::text, 'avatar', p.avatar) order by b.created_at desc)
      from public.friend_blocks b join public.profiles p on p.user_id = b.blocked
      where b.blocker = me
    ), '[]'::jsonb)
  );
end;
$$;

-- Internal helpers are not callable from the API.
revoke all on function public.friend_limits() from public, anon, authenticated;
revoke all on function public.friend_me() from public, anon, authenticated;
revoke all on function public.friend_target(uuid, text) from public, anon, authenticated;
revoke all on function public.friend_streak(uuid) from public, anon, authenticated;
revoke all on function public.friend_card(uuid, uuid) from public, anon, authenticated;

revoke all on function public.friend_find(text) from public, anon;
revoke all on function public.friend_request(text) from public, anon;
revoke all on function public.friend_respond(text, boolean) from public, anon;
revoke all on function public.friend_remove(text) from public, anon;
revoke all on function public.friend_block(text) from public, anon;
revoke all on function public.friend_unblock(text) from public, anon;
revoke all on function public.friend_list() from public, anon;
grant execute on function public.friend_find(text) to authenticated;
grant execute on function public.friend_request(text) to authenticated;
grant execute on function public.friend_respond(text, boolean) to authenticated;
grant execute on function public.friend_remove(text) to authenticated;
grant execute on function public.friend_block(text) to authenticated;
grant execute on function public.friend_unblock(text) to authenticated;
grant execute on function public.friend_list() to authenticated;
