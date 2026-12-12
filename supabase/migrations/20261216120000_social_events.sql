-- Stage 6: events and badges. An event is a time window with an XP goal; reaching the goal inside the
-- window earns its badge. Events are added by the team with SQL (see docs/social-plan.md); every title and
-- description is stored in all six interface languages, so the server never shows an untranslated text.

create table public.events (
  id text primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  goal_xp integer not null,
  -- The badge picture: one emoji.
  badge text not null,
  title jsonb not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  constraint events_id check (id ~ '^[a-z0-9_-]{2,40}$'),
  constraint events_window check (ends_at > starts_at),
  constraint events_goal check (goal_xp between 1 and 100000),
  constraint events_badge check (char_length(badge) between 1 and 8),
  constraint events_title_langs check (title ?& array['en', 'ru', 'he', 'uk', 'es', 'fr']),
  constraint events_body_langs check (body ?& array['en', 'ru', 'he', 'uk', 'es', 'fr'])
);
create index events_window_idx on public.events (ends_at, starts_at);

create table public.user_badges (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id text not null references public.events (id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

alter table public.events enable row level security;
alter table public.user_badges enable row level security;
revoke all on public.events from anon, authenticated;
revoke all on public.user_badges from anon, authenticated;
grant select on public.user_badges to authenticated;
create policy user_badges_own on public.user_badges for select to authenticated using (user_id = auth.uid());

create or replace function public.event_progress(p_user uuid, p_event public.events)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount), 0)::int from public.xp_events
  where user_id = p_user and weekly and created_at >= p_event.starts_at and created_at < p_event.ends_at;
$$;

-- After new XP: give the badge of every running event whose goal is now reached.
create or replace function public.event_award()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.events;
begin
  if not new.weekly or new.amount <= 0 then
    return null;
  end if;
  for e in
    select * from public.events
    where starts_at <= new.created_at and ends_at > new.created_at
      and not exists (select 1 from public.user_badges b where b.user_id = new.user_id and b.event_id = events.id)
  loop
    if public.event_progress(new.user_id, e) >= e.goal_xp then
      insert into public.user_badges (user_id, event_id) values (new.user_id, e.id) on conflict do nothing;
    end if;
  end loop;
  return null;
end;
$$;

create trigger xp_events_badges
  after insert on public.xp_events
  for each row execute function public.event_award();

create or replace function public.event_text(p_texts jsonb, p_lang text)
returns text
language sql
immutable
set search_path = ''
as $$ select coalesce(p_texts ->> p_lang, p_texts ->> 'en') $$;

-- Events to show: running, starting within a week, or ended in the last three days. Texts in the asked language.
create or replace function public.events_current(p_lang text default 'en')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'title', public.event_text(e.title, p_lang),
    'body', public.event_text(e.body, p_lang),
    'badge', e.badge,
    'starts_at', e.starts_at,
    'ends_at', e.ends_at,
    'goal_xp', e.goal_xp,
    'progress', case when e.starts_at <= now() then least(public.event_progress(auth.uid(), e), e.goal_xp) else 0 end,
    'earned', exists (select 1 from public.user_badges b where b.user_id = auth.uid() and b.event_id = e.id),
    'state', case when e.starts_at > now() then 'upcoming' when e.ends_at <= now() then 'ended' else 'active' end
  ) order by e.starts_at), '[]'::jsonb)
  from public.events e
  where auth.uid() is not null
    and e.ends_at > now() - interval '3 days'
    and e.starts_at < now() + interval '7 days';
$$;

-- All badges the caller has earned, newest first.
create or replace function public.my_badges(p_lang text default 'en')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'event_id', e.id,
    'badge', e.badge,
    'title', public.event_text(e.title, p_lang),
    'earned_at', b.earned_at
  ) order by b.earned_at desc), '[]'::jsonb)
  from public.user_badges b join public.events e on e.id = b.event_id
  where b.user_id = auth.uid();
$$;

revoke all on function public.event_progress(uuid, public.events) from public, anon, authenticated;
revoke all on function public.event_award() from public, anon, authenticated;
revoke all on function public.events_current(text) from public, anon;
revoke all on function public.my_badges(text) from public, anon;
grant execute on function public.events_current(text) to authenticated;
grant execute on function public.my_badges(text) to authenticated;
