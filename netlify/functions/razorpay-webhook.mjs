import {
  json, config, hmacHex, safeEqualHex, razorpayRequest, supabaseRequest
} from "./_razorpay-common.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });
  const cfg = config();
  if (!cfg.supabaseUrl || !cfg.serviceKey || !cfg.razorpayKeyId ||
      !cfg.razorpayKeySecret || !cfg.webhookSecret ||
      !cfg.premiumPlanId || !cfg.fullPlanId) {
    return json(503, { error: "Razorpay webhook is not configured." });
  }

  let rawBody;
  try { rawBody = await request.text(); } catch { return json(400, { error: "Invalid webhook body." }); }
  if (!rawBody || rawBody.length > 1024 * 1024) return json(400, { error: "Invalid webhook body size." });
  const signature = request.headers.get("x-razorpay-signature") || "";
  const expected = hmacHex(cfg.webhookSecret, rawBody);
  if (!safeEqualHex(expected, signature)) return json(401, { error: "Invalid Razorpay webhook signature." });

  const eventId = request.headers.get("x-razorpay-event-id") || "";
  if (!eventId || eventId.length > 200) return json(400, { error: "Missing Razorpay event ID." });
  let event;
  try { event = JSON.parse(rawBody); } catch { return json(400, { error: "Invalid webhook JSON." }); }

  const eventType = event?.event;
  try {
    // Refunds are verified against Razorpay's payment API, not trusted from the
    // webhook payload alone. Only a full refund reverses paid entitlement.
    if (eventType === "payment.refunded") {
      const incomingPayment = event?.payload?.payment?.entity;
      if (!incomingPayment?.id) return json(400, { error: "Refund payment details are missing." });
      const paymentResponse = await razorpayRequest(cfg, "/payments/" + encodeURIComponent(incomingPayment.id));
      if (!paymentResponse.ok) return json(503, { error: "Could not verify refunded payment with Razorpay." });
      const payment = await paymentResponse.json();
      if (payment.id !== incomingPayment.id || !payment.subscription_id || payment.currency !== "INR") {
        return json(400, { error: "Refund payment identity, currency or subscription link is invalid." });
      }
      const amount = Number(payment.amount);
      const amountRefunded = Number(payment.amount_refunded);
      if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(amountRefunded) ||
          amount <= 0 || amountRefunded < 0 || amountRefunded > amount) {
        return json(400, { error: "Razorpay refund amounts are invalid." });
      }
      const rpc = await supabaseRequest(cfg, "/rest/v1/rpc/process_razorpay_refund_event", {
        method: "POST",
        body: JSON.stringify({
          p_event_id: eventId,
          p_subscription_id: payment.subscription_id,
          p_payment_id: payment.id,
          p_amount: amount,
          p_amount_refunded: amountRefunded
        })
      });
      if (!rpc.ok) return json(503, { error: "Refund event could not be committed. Razorpay may retry this webhook." });
      const result = await rpc.json();
      const row = Array.isArray(result) ? result[0] : result;
      if (!row?.processed) return json(503, { error: "Refund event was not processed." });
      return json(200, { received: true, duplicate: Boolean(row.duplicate), status: row.reason });
    }

    const supported = new Set([
      "subscription.activated", "subscription.charged", "subscription.resumed",
      "subscription.pending", "subscription.halted", "subscription.paused",
      "subscription.cancelled", "subscription.completed"
    ]);
    if (!supported.has(eventType)) return json(200, { received: true, ignored: true });
    const incoming = event?.payload?.subscription?.entity;
    if (!incoming?.id) return json(400, { error: "Subscription details are missing." });

    const fetchedResponse = await razorpayRequest(cfg, "/subscriptions/" + encodeURIComponent(incoming.id));
    if (!fetchedResponse.ok) return json(503, { error: "Could not verify subscription with Razorpay." });
    const subscription = await fetchedResponse.json();
    const plan = subscription.plan_id === cfg.premiumPlanId ? "premium"
      : subscription.plan_id === cfg.fullPlanId ? "full" : null;
    if (!plan || subscription.id !== incoming.id) return json(400, { error: "Subscription plan or identity mismatch." });

    const activeEvent = ["subscription.activated", "subscription.charged", "subscription.resumed"].includes(eventType);
    const status = String(subscription.status || "");
    // Razorpay webhooks can be delivered out of order. The fetched subscription
    // is authoritative: if a later cancellation/pause already changed its state,
    // acknowledge this stale activation/charge event instead of retrying forever.
    if (activeEvent && status !== "active") {
      if (["pending", "halted", "paused", "cancelled", "completed", "expired"].includes(status)) {
        return json(200, { received: true, ignored: true, reason: "subscription_not_active" });
      }
      return json(503, { error: "Razorpay subscription state is not yet authoritative. The webhook may retry." });
    }

    const toIso = value => Number.isFinite(Number(value)) && Number(value) > 0
      ? new Date(Number(value) * 1000).toISOString() : null;
    const periodStart = toIso(subscription.current_start);
    const periodEnd = toIso(subscription.current_end);
    const paymentEntity = event?.payload?.payment?.entity;
    const rpc = await supabaseRequest(cfg, "/rest/v1/rpc/process_razorpay_subscription_event", {
      method: "POST",
      body: JSON.stringify({
        p_event_id: eventId,
        p_event_type: eventType,
        p_subscription_id: subscription.id,
        p_subscription_status: status,
        p_current_start: periodStart,
        p_current_end: periodEnd,
        p_payment_id: paymentEntity?.id || null,
        p_customer_id: subscription.customer_id || null
      })
    });
    if (!rpc.ok) return json(503, { error: "Subscription event could not be committed. Razorpay may retry this webhook." });
    const result = await rpc.json();
    const row = Array.isArray(result) ? result[0] : result;
    if (!row?.processed) {
      if (row?.reason === "unknown_subscription") return json(503, { error: "Subscription account link is not available yet. Razorpay should retry this event." });
      return json(503, { error: "Subscription event was not processed." });
    }
    return json(200, { received: true, duplicate: Boolean(row.duplicate), status: row.reason });
  } catch {
    return json(503, { error: "Webhook processing failed. Razorpay may retry this event." });
  }
}
