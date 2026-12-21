-- Sign in with Apple refresh tokens, kept so that deleting an account can revoke the sign-in at Apple
-- (App Store guideline 5.1.1(v)). Written and read only by the apple-token edge function with the
-- service role; the app never sees a token after it has sent Apple's one-time code.
create table if not exists public.apple_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token text not null check (length(refresh_token) between 1 and 2048),
  updated_at timestamptz not null default now()
);

alter table public.apple_tokens enable row level security;
revoke all on table public.apple_tokens from public, anon, authenticated;
grant select, insert, update, delete on table public.apple_tokens to service_role;

comment on table public.apple_tokens is 'Sign in with Apple refresh tokens; service role only (apple-token edge function).';
