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

    const disputeEvents = new Set([
      "payment.dispute.created", "payment.dispute.under_review",
      "payment.dispute.action_required", "payment.dispute.won",
      "payment.dispute.lost", "payment.dispute.closed"
    ]);
    if (disputeEvents.has(eventType)) {
      const incomingDispute = event?.payload?.dispute?.entity;
      if (!incomingDispute?.id) return json(400, { error: "Dispute details are missing." });
      const disputeResponse = await razorpayRequest(cfg, "/disputes/" + encodeURIComponent(incomingDispute.id));
      if (!disputeResponse.ok) return json(503, { error: "Could not verify dispute with Razorpay." });
      const dispute = await disputeResponse.json();
      const paymentId = dispute.payment_id || event?.payload?.payment?.entity?.id;
      const amount = Number(dispute.amount);
      const amountDeducted = Number(dispute.amount_deducted ?? 0);
      if (dispute.id !== incomingDispute.id || !paymentId ||
          !Number.isSafeInteger(amount) || amount <= 0 ||
          !Number.isSafeInteger(amountDeducted) || amountDeducted < 0 || amountDeducted > amount ||
          dispute.currency !== "INR") {
        return json(400, { error: "Razorpay dispute identity, amount or currency is invalid." });
      }
      const paymentResponse = await razorpayRequest(cfg, "/payments/" + encodeURIComponent(paymentId));
      if (!paymentResponse.ok) return json(503, { error: "Could not verify disputed payment with Razorpay." });
      const payment = await paymentResponse.json();
      if (payment.id !== paymentId || payment.currency !== "INR" || !payment.subscription_id) {
        return json(400, { error: "Disputed payment is not linked to a valid INR subscription." });
      }
      const subscriptionResponse = await razorpayRequest(cfg, "/subscriptions/" + encodeURIComponent(payment.subscription_id));
      if (!subscriptionResponse.ok) return json(503, { error: "Could not verify disputed subscription with Razorpay." });
      const subscription = await subscriptionResponse.json();
      if (subscription.id !== payment.subscription_id ||
          ![cfg.premiumPlanId, cfg.fullPlanId].includes(subscription.plan_id)) {
        return json(400, { error: "Dispute subscription identity or plan is invalid." });
      }
      let disputeStatus = String(dispute.status || "");
      if (eventType === "payment.dispute.action_required" && disputeStatus === "open") {
        disputeStatus = "action_required";
      }
      if (!["open", "under_review", "action_required", "won", "lost", "closed"].includes(disputeStatus)) {
        return json(503, { error: "Razorpay returned an unsupported dispute state." });
      }
      const respondBy = Number.isFinite(Number(dispute.respond_by)) && Number(dispute.respond_by) > 0
        ? new Date(Number(dispute.respond_by) * 1000).toISOString() : null;
      const rpc = await supabaseRequest(cfg, "/rest/v1/rpc/process_razorpay_dispute_event", {
        method: "POST",
        body: JSON.stringify({
          p_event_id: eventId,
          p_dispute_id: dispute.id,
          p_payment_id: payment.id,
          p_subscription_id: subscription.id,
          p_subscription_status: String(subscription.status || ""),
          p_status: disputeStatus,
          p_amount: amount,
          p_currency: dispute.currency,
          p_amount_deducted: amountDeducted,
          p_reason_code: dispute.reason_code || null,
          p_phase: dispute.phase || null,
          p_respond_by: respondBy
        })
      });
      if (!rpc.ok) return json(503, { error: "Dispute event could not be committed. Razorpay may retry this webhook." });
      const result = await rpc.json();
      const row = Array.isArray(result) ? result[0] : result;
      if (!row?.processed) {
        if (["unknown_subscription", "dispute_link_mismatch"].includes(row?.reason)) {
          return json(503, { error: "Dispute account link is not available or does not match. Razorpay may retry this event." });
        }
        return json(503, { error: "Dispute event was not processed." });
      }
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
