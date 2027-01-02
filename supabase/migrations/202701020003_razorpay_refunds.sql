-- Full Razorpay refunds revoke the matching paid entitlement atomically.
-- Partial refunds are recorded but do not automatically cancel the subscription.
alter table public.subscription_checkout_sessions
  drop constraint if exists subscription_checkout_sessions_status_check;
alter table public.subscription_checkout_sessions
  add constraint subscription_checkout_sessions_status_check
  check (status in ('created','checkout_verified','active','pending','cancelled','expired','refunded'));

create or replace function public.process_razorpay_refund_event(
  p_event_id text,
  p_subscription_id text,
  p_payment_id text,
  p_amount bigint,
  p_amount_refunded bigint
)
returns table(processed boolean, duplicate boolean, reason text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.subscription_checkout_sessions%rowtype;
  v_inserted integer := 0;
  v_full_refund boolean;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0
     or p_subscription_id is null or length(trim(p_subscription_id)) = 0
     or p_payment_id is null or length(trim(p_payment_id)) = 0
     or p_amount is null or p_amount <= 0
     or p_amount_refunded is null or p_amount_refunded < 0
     or p_amount_refunded > p_amount then
    return query select false, false, 'invalid_refund'::text; return;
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

  v_full_refund := p_amount_refunded = p_amount;
  if v_full_refund then
    update public.user_subscriptions
      set status = 'refunded', updated_at = now()
      where user_id = v_session.user_id
        and provider = 'razorpay'
        and provider_subscription_id = p_subscription_id;
    update public.subscription_checkout_sessions
      set status = 'refunded', updated_at = now()
      where id = v_session.id;
  end if;

  return query select true, false,
    case when v_full_refund then 'full_refund_entitlement_revoked' else 'partial_refund_recorded' end;
end;
$$;

revoke all on function public.process_razorpay_refund_event(text,text,text,bigint,bigint) from public, anon, authenticated;
grant execute on function public.process_razorpay_refund_event(text,text,text,bigint,bigint) to service_role;
