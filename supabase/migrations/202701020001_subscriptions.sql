-- ApplyzeM subscription entitlement foundation.
-- Run after 202612310001_initial.sql in the Supabase SQL Editor.
-- Client sessions may read only their own entitlement. Only trusted server-side
-- code using the Supabase service role may create or change paid entitlements.
create table if not exists public.user_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free'
    check (plan in ('free', 'premium', 'full')),
  status text not null default 'active'
    check (status in ('active', 'pending', 'cancelled', 'expired', 'refunded')),
  provider text
    check (provider is null or provider in ('razorpay', 'stripe', 'manual')),
  provider_customer_id text,
  provider_subscription_id text,
  provider_payment_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint paid_plan_requires_provider check (
    plan = 'free' or provider is not null
  ),
  constraint period_is_ordered check (
    current_period_start is null or current_period_end is null
    or current_period_end > current_period_start
  )
);

create unique index if not exists user_subscriptions_provider_subscription_unique
  on public.user_subscriptions(provider, provider_subscription_id)
  where provider_subscription_id is not null;
create unique index if not exists user_subscriptions_provider_payment_unique
  on public.user_subscriptions(provider, provider_payment_id)
  where provider_payment_id is not null;

alter table public.user_subscriptions enable row level security;
revoke all on table public.user_subscriptions from anon, authenticated;
grant select on table public.user_subscriptions to authenticated;
drop policy if exists "Users can read own subscription" on public.user_subscriptions;
create policy "Users can read own subscription"
  on public.user_subscriptions for select to authenticated
  using (auth.uid() = user_id);

-- Payment webhook idempotency ledger. Never expose provider payloads to clients.
create table if not exists public.subscription_payment_events (
  provider text not null check (provider in ('razorpay', 'stripe', 'manual')),
  provider_event_id text not null,
  processed_at timestamptz not null default now(),
  primary key (provider, provider_event_id)
);
alter table public.subscription_payment_events enable row level security;
revoke all on table public.subscription_payment_events from anon, authenticated;

-- Explicitly grant trusted backend role access; never expose its key in the browser.
grant select, insert, update, delete on table public.user_subscriptions to service_role;
grant select, insert, update, delete on table public.subscription_payment_events to service_role;
