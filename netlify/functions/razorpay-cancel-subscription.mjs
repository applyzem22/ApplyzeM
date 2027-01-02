import { json, config, verifiedUser, supabaseRequest, razorpayRequest } from "./_razorpay-common.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });
  const cfg = config();
  if (!cfg.supabaseUrl || !cfg.anonKey || !cfg.serviceKey ||
      !cfg.razorpayKeyId || !cfg.razorpayKeySecret) {
    return json(503, { error: "Secure subscription cancellation is not configured." });
  }
  try {
    const user = await verifiedUser(request, cfg);
    if (!user) return json(401, { error: "Sign in to manage your subscription." });

    const lookup = await supabaseRequest(cfg,
      "/rest/v1/user_subscriptions?user_id=eq." + encodeURIComponent(user.id) +
      "&select=provider,provider_subscription_id,status,current_period_end,cancel_at_period_end&limit=1");
    if (!lookup.ok) return json(503, { error: "Could not load your current subscription." });
    const rows = await lookup.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || row.provider !== "razorpay" || !row.provider_subscription_id ||
        row.status !== "active" || (row.current_period_end && Date.parse(row.current_period_end) <= Date.now())) {
      return json(409, { error: "There is no active Razorpay subscription to cancel." });
    }
    if (row.cancel_at_period_end) {
      return json(200, { cancelled: true, alreadyScheduled: true, currentPeriodEnd: row.current_period_end });
    }

    const providerResponse = await razorpayRequest(cfg,
      "/subscriptions/" + encodeURIComponent(row.provider_subscription_id));
    if (!providerResponse.ok) return json(503, { error: "Could not verify the subscription with Razorpay." });
    const subscription = await providerResponse.json();
    if (subscription.id !== row.provider_subscription_id ||
        ![cfg.premiumPlanId, cfg.fullPlanId].includes(subscription.plan_id)) {
      return json(409, { error: "The subscription identity could not be verified." });
    }
    if (subscription.status !== "active") {
      return json(409, { error: "Razorpay no longer reports this subscription as active. Refresh your plan status." });
    }

    if (!subscription.cancel_at_cycle_end) {
      const cancelResponse = await razorpayRequest(cfg,
        "/subscriptions/" + encodeURIComponent(row.provider_subscription_id) + "/cancel",
        { method: "POST", body: JSON.stringify({ cancel_at_cycle_end: true }) });
      if (!cancelResponse.ok) return json(502, { error: "Razorpay could not schedule cancellation. Your plan was not changed." });
    }

    const updated = await supabaseRequest(cfg,
      "/rest/v1/user_subscriptions?user_id=eq." + encodeURIComponent(user.id) +
      "&provider=eq.razorpay&provider_subscription_id=eq." + encodeURIComponent(row.provider_subscription_id),
      { method: "PATCH", body: JSON.stringify({ cancel_at_period_end: true, updated_at: new Date().toISOString() }) });
    if (!updated.ok) return json(503, { error: "Cancellation was scheduled with Razorpay, but the account status could not be updated. Refresh or contact support; do not purchase again." });
    return json(200, { cancelled: true, alreadyScheduled: false, currentPeriodEnd: row.current_period_end });
  } catch {
    return json(503, { error: "Subscription cancellation could not be completed securely." });
  }
}
