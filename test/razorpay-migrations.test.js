"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "supabase", "migrations");
const entitlement = fs.readFileSync(path.join(root, "202701020001_subscriptions.sql"), "utf8");
const webhook = fs.readFileSync(path.join(root, "202701020002_razorpay_subscriptions.sql"), "utf8");
const refunds = fs.readFileSync(path.join(root, "202701020003_razorpay_refunds.sql"), "utf8");
const disputes = fs.readFileSync(path.join(root, "202701020004_razorpay_disputes.sql"), "utf8");
const staleWebhookGuard = fs.readFileSync(path.join(root, "202701020005_guard_stale_subscription_webhooks.sql"), "utf8");

test("subscription tables deny client writes and expose only own entitlement reads", () => {
  assert.match(entitlement, /alter table public\.user_subscriptions enable row level security/i);
  assert.match(entitlement, /revoke all on table public\.user_subscriptions from anon, authenticated/i);
  assert.match(entitlement, /using \(auth\.uid\(\) = user_id\)/i);
  assert.match(entitlement, /grant select, insert, update, delete on table public\.user_subscriptions to service_role/i);
  assert.match(entitlement, /subscription_payment_events enable row level security/i);
});

test("daily quota is atomic, UTC-based, account-scoped and idempotent per job", () => {
  assert.match(entitlement, /usage_date date not null default \(now\(\) at time zone 'UTC'\)::date/i);
  assert.match(entitlement, /primary key \(user_id, usage_date, job_id\)/i);
  assert.match(entitlement, /for update/i);
  assert.match(entitlement, /when 'premium' then 3 when 'full' then 2147483647 else 1/i);
  assert.match(entitlement, /'already_reserved'/i);
  assert.match(entitlement, /revoke all on function public\.consume_auto_apply_quota\(uuid, text\) from public, anon, authenticated/i);
  assert.match(entitlement, /grant execute on function public\.consume_auto_apply_quota\(uuid, text\) to service_role/i);
});

test("subscription webhook RPC is service-role-only and provider-event idempotent", () => {
  assert.match(entitlement, /primary key \(provider, provider_event_id\)/i);
  assert.match(webhook, /on conflict \(provider, provider_event_id\) do nothing/i);
  assert.ok(webhook.includes("cancel_at_period_end = public.user_subscriptions.cancel_at_period_end"));
  assert.match(webhook, /for update/i);
  assert.match(webhook, /revoke all on function public\.process_razorpay_subscription_event/i);
  assert.match(webhook, /grant execute on function public\.process_razorpay_subscription_event[^;]+to service_role/i);
});

test("full refund revokes only the matching Razorpay subscription entitlement", () => {
  assert.match(refunds, /p_amount_refunded = p_amount/i);
  assert.match(refunds, /provider = 'razorpay'/i);
  assert.match(refunds, /provider_subscription_id = p_subscription_id/i);
  assert.match(refunds, /status = 'refunded'/i);
  assert.match(refunds, /partial_refund_recorded/i);
  assert.match(refunds, /on conflict \(provider, provider_event_id\) do nothing/i);
  assert.match(refunds, /grant execute on function public\.process_razorpay_refund_event[^;]+to service_role/i);
});

 
test("disputes are recorded idempotently and hold paid capacity until resolved", () => {
  assert.match(disputes, /subscription_payment_disputes enable row level security/i);
  assert.match(disputes, /subscription_checkout_one_open_per_user/i);
  assert.ok(disputes.includes("as $trigger$" + "\nbegin"));
  assert.ok(disputes.includes("\nend;\n$trigger$;"));
  assert.match(disputes, /revoke all on table public\.subscription_payment_disputes from anon, authenticated/i);
  assert.match(disputes, /grant execute on function public\.process_razorpay_dispute_event[^;]+to service_role/i);
  assert.match(disputes, /on conflict \(provider, provider_event_id\) do nothing/i);
  assert.match(disputes, /dispute_hold = case when status = 'active' then true/i);
  assert.match(disputes, /p_subscription_status = 'active'/i);
  assert.match(disputes, /status = 'pending'/i);
  assert.match(disputes, /p_status = 'lost'/i);
  assert.match(disputes, /create trigger enforce_razorpay_dispute_entitlement_hold/i);
  assert.match(disputes, /old\.status in \('cancelled','expired','refunded'\)/i);
  assert.match(disputes, /d\.status in \('open','under_review','action_required','closed'\)/i);
});


test("older subscription webhooks cannot overwrite a newer account checkout", () => {
  assert.match(staleWebhookGuard, /newer\.created_at > v_subscription_created_at/i);
  assert.match(staleWebhookGuard, /if tg_op = 'UPDATE' then\s+return old;/i);
  assert.match(staleWebhookGuard, /return null;/i);
  assert.match(staleWebhookGuard, /create or replace function public\.enforce_razorpay_dispute_entitlement_hold/i);
});
