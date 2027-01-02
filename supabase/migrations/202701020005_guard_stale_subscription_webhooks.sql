-- Ignore events for an older checkout once a newer checkout exists for the same account.
-- This prevents delayed activation/charge webhooks from an old subscription
-- overwriting the entitlement created by a newer checkout.
create or replace function public.enforce_razorpay_dispute_entitlement_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trigger$
declare
  v_subscription_created_at timestamptz;
  v_newer_checkout_exists boolean := false;
begin
  if new.provider = 'razorpay' and new.provider_subscription_id is not null then
    select s.created_at into v_subscription_created_at
      from public.subscription_checkout_sessions s
      where s.user_id = new.user_id
        and s.provider_subscription_id = new.provider_subscription_id
      limit 1;

    if v_subscription_created_at is not null then
      select exists (
        select 1
          from public.subscription_checkout_sessions newer
         where newer.user_id = new.user_id
           and newer.created_at > v_subscription_created_at
      ) into v_newer_checkout_exists;

      if v_newer_checkout_exists then
        if tg_op = 'UPDATE' then
          return old;
        end if;
        return null;
      end if;
    end if;
  end if;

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
