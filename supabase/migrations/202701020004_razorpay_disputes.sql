-- Record Razorpay disputes and pause paid Auto-Apply capacity while a chargeback is unresolved.
alter table public.user_subscriptions
  add column if not exists dispute_hold boolean not null default false;

create table if not exists public.subscription_payment_disputes (
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  provider_dispute_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_subscription_id text not null,
  provider_payment_id text not null,
  status text not null check (status in ('open','under_review','action_required','won','lost','closed')),
  amount bigint not null check (amount > 0),
  currency text not null check (currency = 'INR'),
  amount_deducted bigint not null default 0 check (amount_deducted >= 0 and amount_deducted <= amount),
  reason_code text,
  phase text,
  respond_by timestamptz,
  last_event_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (provider, provider_dispute_id)
);
create unique index if not exists subscription_checkout_one_open_per_user
  on public.subscription_checkout_sessions(user_id)
  where status in ('created','checkout_verified','active','pending');

alter table public.subscription_payment_disputes enable row level security;
revoke all on table public.subscription_payment_disputes from anon, authenticated;
grant select, insert, update, delete on table public.subscription_payment_disputes to service_role;

-- Prevent a later/out-of-order subscription event from restoring capacity while
-- a chargeback is unresolved or has been lost.
create or replace function public.enforce_razorpay_dispute_entitlement_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trigger$
begin
  -- A delayed activation/charge webhook must never undo a terminal cancellation,
  -- expiry or full refund for the same provider subscription.
  if tg_op = 'UPDATE'
     and old.provider = 'razorpay'
     and old.provider_subscription_id = new.provider_subscription_id
     and old.status in ('cancelled','expired','refunded') then
    new.status := old.status;
    new.dispute_hold := false;
    return new;
  end if;

  if new.provider = 'razorpay'
     and new.provider_subscription_id is not null
     and new.status = 'active' then
    if exists (
      select 1 from public.subscription_payment_disputes d
      where d.provider = 'razorpay'
        and d.provider_subscription_id = new.provider_subscription_id
        and d.status = 'lost'
    ) then
      new.status := 'cancelled';
      new.dispute_hold := false;
    elsif exists (
      select 1 from public.subscription_payment_disputes d
      where d.provider = 'razorpay'
        and d.provider_subscription_id = new.provider_subscription_id
        and d.status in ('open','under_review','action_required','closed')
    ) then
      new.status := 'pending';
      new.dispute_hold := true;
    end if;
  end if;
  return new;
end;
$trigger$;

revoke all on function public.enforce_razorpay_dispute_entitlement_hold() from public, anon, authenticated;
grant execute on function public.enforce_razorpay_dispute_entitlement_hold() to service_role;
drop trigger if exists enforce_razorpay_dispute_entitlement_hold on public.user_subscriptions;
create trigger enforce_razorpay_dispute_entitlement_hold
  before insert or update of status, provider_subscription_id
  on public.user_subscriptions
  for each row execute function public.enforce_razorpay_dispute_entitlement_hold();

create or replace function public.process_razorpay_dispute_event(
  p_event_id text,
  p_dispute_id text,
  p_payment_id text,
  p_subscription_id text,
  p_subscription_status text,
  p_status text,
  p_amount bigint,
  p_currency text,
  p_amount_deducted bigint,
  p_reason_code text default null,
  p_phase text default null,
  p_respond_by timestamptz default null
)
returns table(processed boolean, duplicate boolean, reason text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.subscription_checkout_sessions%rowtype;
  v_existing public.subscription_payment_disputes%rowtype;
  v_inserted integer := 0;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0
     or p_dispute_id is null or length(trim(p_dispute_id)) = 0
     or p_payment_id is null or length(trim(p_payment_id)) = 0
     or p_subscription_id is null or length(trim(p_subscription_id)) = 0
     or p_subscription_status is null or p_subscription_status not in ('active','pending','halted','paused','cancelled','completed','expired','created','authenticated')
     or p_status is null or p_status not in ('open','under_review','action_required','won','lost','closed')
     or p_amount is null or p_amount <= 0
     or p_currency is null or p_currency <> 'INR'
     or p_amount_deducted is null or p_amount_deducted < 0 or p_amount_deducted > p_amount then
    return query select false, false, 'invalid_dispute'::text; return;
  end if;

  select * into v_session
    from public.subscription_checkout_sessions
    where provider_subscription_id = p_subscription_id
    for update;
  if not found then
    return query select false, false, 'unknown_subscription'::text; return;
  end if;

  -- Serialize events for the same dispute so two first-seen webhook deliveries
  -- cannot race while establishing the provider-dispute-to-account link.
  perform pg_advisory_xact_lock(hashtext('razorpay:' || p_dispute_id)::bigint);

  select * into v_existing
    from public.subscription_payment_disputes
    where provider = 'razorpay' and provider_dispute_id = p_dispute_id
    for update;
  if found and (v_existing.user_id <> v_session.user_id
      or v_existing.provider_subscription_id <> p_subscription_id
      or v_existing.provider_payment_id <> p_payment_id) then
    return query select false, false, 'dispute_link_mismatch'::text; return;
  end if;

  insert into public.subscription_payment_events(provider, provider_event_id)
    values ('razorpay', p_event_id)
    on conflict (provider, provider_event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return query select true, true, 'duplicate_event'::text; return;
  end if;

  insert into public.subscription_payment_disputes(
    provider, provider_dispute_id, user_id, provider_subscription_id,
    provider_payment_id, status, amount, currency, amount_deducted,
    reason_code, phase, respond_by, last_event_id, updated_at
  ) values (
    'razorpay', p_dispute_id, v_session.user_id, p_subscription_id,
    p_payment_id, p_status, p_amount, p_currency, p_amount_deducted,
    p_reason_code, p_phase, p_respond_by, p_event_id, now()
  )
  on conflict (provider, provider_dispute_id) do update set
    status = excluded.status,
    amount = excluded.amount,
    currency = excluded.currency,
    amount_deducted = excluded.amount_deducted,
    reason_code = excluded.reason_code,
    phase = excluded.phase,
    respond_by = excluded.respond_by,
    last_event_id = excluded.last_event_id,
    updated_at = now()
  ;

  if p_status in ('open','under_review','action_required') then
    update public.user_subscriptions
      set dispute_hold = case when status = 'active' then true else dispute_hold end,
          status = case when status = 'active' then 'pending' else status end,
          updated_at = now()
      where user_id = v_session.user_id
        and provider = 'razorpay'
        and provider_subscription_id = p_subscription_id;
  elsif p_status = 'won' then
    update public.user_subscriptions
      set status = 'active', dispute_hold = false, updated_at = now()
      where user_id = v_session.user_id
        and provider = 'razorpay'
        and provider_subscription_id = p_subscription_id
        and dispute_hold = true
        and status = 'pending'
        and p_subscription_status = 'active'
        and current_period_end > now();
  elsif p_status = 'closed' then
    update public.user_subscriptions
      set dispute_hold = case when status = 'active' then true else dispute_hold end,
          status = case when status = 'active' then 'pending' else status end,
          updated_at = now()
      where user_id = v_session.user_id
        and provider = 'razorpay'
        and provider_subscription_id = p_subscription_id;
  elsif p_status = 'lost' then
    update public.user_subscriptions
      set status = 'cancelled', dispute_hold = false, updated_at = now()
      where user_id = v_session.user_id
        and provider = 'razorpay'
        and provider_subscription_id = p_subscription_id;
    update public.subscription_checkout_sessions
      set status = 'cancelled', updated_at = now()
      where provider_subscription_id = p_subscription_id;
  end if;

  return query select true, false, ('dispute_' || p_status)::text;
end;
$$;

revoke all on function public.process_razorpay_dispute_event(text,text,text,text,text,text,bigint,text,bigint,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.process_razorpay_dispute_event(text,text,text,text,text,text,bigint,text,bigint,text,text,timestamptz) to service_role;
