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
    plan = 'free' or (
      provider is not null
      and current_period_start is not null
      and current_period_end is not null
    )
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


-- Daily Auto-Apply usage is counted per authenticated account, never per browser.
create table if not exists public.subscription_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default (now() at time zone 'UTC')::date,
  jobs_used integer not null default 0 check (jobs_used >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);
alter table public.subscription_daily_usage enable row level security;
revoke all on table public.subscription_daily_usage from anon, authenticated;
grant select, insert, update, delete on table public.subscription_daily_usage to service_role;

-- Atomically reserve one application slot. Call only from trusted server code
-- after validating the user's Supabase access token. Repeated calls each reserve
-- one job; clients must call once per job they are actually preparing.
create or replace function public.consume_auto_apply_quota(p_user_id uuid)
returns table (allowed boolean, plan text, jobs_used integer, daily_limit integer, reason text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text := 'free';
  v_status text := 'active';
  v_limit integer := 1;
  v_used integer := 0;
  v_today date := (now() at time zone 'UTC')::date;
begin
  if p_user_id is null then
    return query select false, 'free'::text, 0, 1, 'unauthenticated'::text;
    return;
  end if;

  select s.plan, s.status into v_plan, v_status
    from public.user_subscriptions s
    where s.user_id = p_user_id
      and (s.current_period_end is null or s.current_period_end > now())
    limit 1;

  if not found or v_status <> 'active' then
    v_plan := 'free';
  end if;

  v_limit := case v_plan when 'premium' then 3 when 'full' then 2147483647 else 1 end;

  insert into public.subscription_daily_usage(user_id, usage_date, jobs_used)
    values (p_user_id, v_today, 0)
    on conflict (user_id, usage_date) do nothing;

  select u.jobs_used into v_used
    from public.subscription_daily_usage u
    where u.user_id = p_user_id and u.usage_date = v_today
    for update;

  if v_used >= v_limit then
    return query select false, v_plan, v_used, v_limit, 'daily_limit_reached'::text;
    return;
  end if;

  update public.subscription_daily_usage
    set jobs_used = jobs_used + 1, updated_at = now()
    where user_id = p_user_id and usage_date = v_today
    returning subscription_daily_usage.jobs_used into v_used;

  return query select true, v_plan, v_used, v_limit, 'reserved'::text;
end;
$$;

revoke all on function public.consume_auto_apply_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_auto_apply_quota(uuid) to service_role;


-- Stable per-job idempotency: selecting the same job again must not consume
-- another daily slot for the same account and UTC day.
create table if not exists public.subscription_quota_reservations (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  job_id text not null check (length(job_id) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (user_id, usage_date, job_id)
);
alter table public.subscription_quota_reservations enable row level security;
revoke all on table public.subscription_quota_reservations from anon, authenticated;
grant select, insert, update, delete on table public.subscription_quota_reservations to service_role;

drop function if exists public.consume_auto_apply_quota(uuid);
create or replace function public.consume_auto_apply_quota(p_user_id uuid, p_job_id text)
returns table (allowed boolean, plan text, jobs_used integer, daily_limit integer, reason text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text := 'free';
  v_status text := 'active';
  v_limit integer := 1;
  v_used integer := 0;
  v_today date := (now() at time zone 'UTC')::date;
  v_inserted integer := 0;
begin
  if p_user_id is null or p_job_id is null or length(trim(p_job_id)) = 0 or length(p_job_id) > 200 then
    return query select false, 'free'::text, 0, 1, 'invalid_request'::text;
    return;
  end if;

  select s.plan, s.status into v_plan, v_status
    from public.user_subscriptions s
    where s.user_id = p_user_id
      and (s.current_period_end is null or s.current_period_end > now())
    limit 1;

  if not found or v_status <> 'active' then v_plan := 'free'; end if;
  v_limit := case v_plan when 'premium' then 3 when 'full' then 2147483647 else 1 end;

  insert into public.subscription_daily_usage(user_id, usage_date, jobs_used)
    values (p_user_id, v_today, 0)
    on conflict (user_id, usage_date) do nothing;

  perform 1 from public.subscription_daily_usage u
    where u.user_id = p_user_id and u.usage_date = v_today for update;

  insert into public.subscription_quota_reservations(user_id, usage_date, job_id)
    values (p_user_id, v_today, trim(p_job_id))
    on conflict (user_id, usage_date, job_id) do nothing;
  get diagnostics v_inserted = row_count;

  select u.jobs_used into v_used
    from public.subscription_daily_usage u
    where u.user_id = p_user_id and u.usage_date = v_today;

  if v_inserted = 0 then
    return query select true, v_plan, v_used, v_limit, 'already_reserved'::text;
    return;
  end if;

  if v_used >= v_limit then
    delete from public.subscription_quota_reservations
      where user_id = p_user_id and usage_date = v_today and job_id = trim(p_job_id);
    return query select false, v_plan, v_used, v_limit, 'daily_limit_reached'::text;
    return;
  end if;

  update public.subscription_daily_usage
    set jobs_used = jobs_used + 1, updated_at = now()
    where user_id = p_user_id and usage_date = v_today
    returning subscription_daily_usage.jobs_used into v_used;

  return query select true, v_plan, v_used, v_limit, 'reserved'::text;
end;
$$;

revoke all on function public.consume_auto_apply_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_auto_apply_quota(uuid, text) to service_role;
