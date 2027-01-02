-- Razorpay recurring subscription checkout and verified webhook processing.
create table if not exists public.subscription_checkout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('premium','full')),
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  provider_subscription_id text not null unique,
  status text not null default 'created' check (status in ('created','checkout_verified','active','pending','cancelled','expired')),
  checkout_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscription_checkout_sessions enable row level security;
revoke all on table public.subscription_checkout_sessions from anon, authenticated;
grant select, insert, update, delete on table public.subscription_checkout_sessions to service_role;

create or replace function public.process_razorpay_subscription_event(
  p_event_id text,
  p_event_type text,
  p_subscription_id text,
  p_subscription_status text,
  p_current_start timestamptz,
  p_current_end timestamptz,
  p_payment_id text default null,
  p_customer_id text default null
)
returns table(processed boolean, duplicate boolean, reason text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.subscription_checkout_sessions%rowtype;
  v_inserted integer := 0;
  v_plan text;
  v_status text;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0
     or p_subscription_id is null or length(trim(p_subscription_id)) = 0 then
    return query select false, false, 'invalid_event'::text; return;
  end if;

  select * into v_session
    from public.subscription_checkout_sessions
    where provider_subscription_id = p_subscription_id
    for update;
  if not found then
    return query select false, false, 'unknown_subscription'::text; return;
  end if;

  insert into public.subscription_payment_events(provider, provider_event_id)
    values ('razorpay', p_event_id)
    on conflict (provider, provider_event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return query select true, true, 'duplicate_event'::text; return;
  end if;

  v_plan := v_session.plan;
  if p_event_type in ('subscription.activated','subscription.charged','subscription.resumed')
     and p_subscription_status = 'active' then
    if p_current_start is null or p_current_end is null or p_current_end <= p_current_start then
      raise exception 'Verified Razorpay subscription period is missing or invalid';
    end if;
    insert into public.user_subscriptions(
      user_id, plan, status, provider, provider_customer_id,
      provider_subscription_id, provider_payment_id,
      current_period_start, current_period_end, cancel_at_period_end, updated_at
    ) values (
      v_session.user_id, v_plan, 'active', 'razorpay', p_customer_id,
      p_subscription_id, p_payment_id,
      p_current_start, p_current_end, false, now()
    )
    on conflict (user_id) do update set
      plan = excluded.plan, status = 'active', provider = 'razorpay',
      provider_customer_id = coalesce(excluded.provider_customer_id, public.user_subscriptions.provider_customer_id),
      provider_subscription_id = excluded.provider_subscription_id,
      provider_payment_id = coalesce(excluded.provider_payment_id, public.user_subscriptions.provider_payment_id),
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = public.user_subscriptions.cancel_at_period_end, updated_at = now();
    update public.subscription_checkout_sessions
      set status = 'active', updated_at = now()
      where id = v_session.id;
  elsif p_event_type in ('subscription.pending','subscription.halted','subscription.paused')
     and p_subscription_status in ('pending','halted','paused') then
    update public.user_subscriptions
      set status = 'pending', updated_at = now()
      where user_id = v_session.user_id
        and provider_subscription_id = p_subscription_id;
    update public.subscription_checkout_sessions
      set status = 'pending', updated_at = now()
      where id = v_session.id;
  elsif p_event_type in ('subscription.cancelled','subscription.completed')
     and p_subscription_status in ('cancelled','completed') then
    update public.user_subscriptions
      set status = case when p_event_type = 'subscription.completed' then 'expired' else 'cancelled' end,
          updated_at = now()
      where user_id = v_session.user_id
        and provider_subscription_id = p_subscription_id;
    update public.subscription_checkout_sessions
      set status = case when p_event_type = 'subscription.completed' then 'expired' else 'cancelled' end,
          updated_at = now()
      where id = v_session.id;
  else
    return query select true, false, 'ignored_event'::text; return;
  end if;

  return query select true, false, 'processed'::text;
end;
$$;

revoke all on function public.process_razorpay_subscription_event(text,text,text,text,timestamptz,timestamptz,text,text) from public, anon, authenticated;
grant execute on function public.process_razorpay_subscription_event(text,text,text,text,timestamptz,timestamptz,text,text) to service_role;
