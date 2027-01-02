import { json, config, verifiedUser, supabaseRequest, razorpayRequest } from "./_razorpay-common.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });
  const cfg = config();
  if (!cfg.supabaseUrl || !cfg.anonKey || !cfg.serviceKey ||
      !cfg.razorpayKeyId || !cfg.razorpayKeySecret) {
    return json(503, { error: "Razorpay checkout is not configured. Paid plans remain locked." });
  }
  let body;
  try { body = await request.json(); } catch { return json(400, { error: "A valid plan is required." }); }
  const plan = body?.plan;
  if (!["premium", "full"].includes(plan)) return json(400, { error: "Choose a valid paid plan." });

  try {
    const user = await verifiedUser(request, cfg);
    if (!user) return json(401, { error: "Sign in before starting a subscription." });

    const entitlementResponse = await supabaseRequest(cfg,
      "/rest/v1/user_subscriptions?user_id=eq." + encodeURIComponent(user.id) +
      "&select=provider,status,current_period_end&limit=1");
    if (!entitlementResponse.ok) return json(503, { error: "Could not check your existing subscription. No new payment was started." });
    const entitlementRows = await entitlementResponse.json();
    const entitlement = Array.isArray(entitlementRows) ? entitlementRows[0] : null;
    const entitlementEnd = entitlement?.current_period_end ? Date.parse(entitlement.current_period_end) : 0;
    if (entitlement?.provider === "razorpay" &&
        ["active", "pending"].includes(entitlement.status) &&
        (!entitlementEnd || entitlementEnd > Date.now())) {
      return json(409, { error: "An existing paid subscription or payment review is already linked to your account. Refresh your plan status; do not start another checkout." });
    }

    const sessionsResponse = await supabaseRequest(cfg,
      "/rest/v1/subscription_checkout_sessions?user_id=eq." + encodeURIComponent(user.id) +
      "&status=in.(created,checkout_verified,active,pending)&select=plan,provider_subscription_id,status&order=created_at.desc&limit=10");
    if (!sessionsResponse.ok) return json(503, { error: "Could not check for an existing checkout. No new payment was started." });
    const sessionRows = await sessionsResponse.json();
    const openSessions = Array.isArray(sessionRows) ? sessionRows : [];
    if (openSessions.some(item => item.status !== "created")) {
      return json(409, { error: "An existing checkout or subscription is already being processed. Do not pay again; refresh your plan status shortly." });
    }
    if (openSessions.length > 1) {
      return json(409, { error: "Multiple unfinished checkouts are linked to this account. Contact support before paying again." });
    }
    const existingSession = openSessions[0] || null;
    if (existingSession) {
      if (existingSession.plan !== plan) {
        return json(409, { error: "A different plan already has an unfinished checkout. Complete or close it before choosing another plan." });
      }
      const existingProviderResponse = await razorpayRequest(cfg,
        "/subscriptions/" + encodeURIComponent(existingSession.provider_subscription_id));
      if (!existingProviderResponse.ok) return json(503, { error: "Could not verify your existing checkout. No new payment was started." });
      const existingProviderSubscription = await existingProviderResponse.json();
      if (existingProviderSubscription.id !== existingSession.provider_subscription_id) {
        return json(503, { error: "Existing checkout identity could not be verified." });
      }
      if (existingProviderSubscription.status === "created") {
        const existingPlanId = existingSession.plan === "premium" ? cfg.premiumPlanId : cfg.fullPlanId;
        if (existingProviderSubscription.plan_id !== existingPlanId) {
          return json(409, { error: "Existing checkout plan does not match your selected account plan. Contact support before paying again." });
        }
        return json(200, {
          keyId: cfg.razorpayKeyId,
          subscriptionId: existingSession.provider_subscription_id,
          plan: existingSession.plan,
          reused: true,
          name: "ApplyzeM",
          description: existingSession.plan === "premium" ? "Premium monthly subscription" : "Full Premium monthly subscription"
        });
      }
      if (!["cancelled", "completed", "expired"].includes(existingProviderSubscription.status)) {
        return json(409, { error: "An existing Razorpay checkout is not yet final. Do not start another payment." });
      }
      const finalStatus = existingProviderSubscription.status === "completed" ? "expired" : "cancelled";
      const closedSession = await supabaseRequest(cfg,
        "/rest/v1/subscription_checkout_sessions?provider_subscription_id=eq." +
        encodeURIComponent(existingSession.provider_subscription_id),
        { method: "PATCH", body: JSON.stringify({ status: finalStatus, updated_at: new Date().toISOString() }) });
      if (!closedSession.ok) return json(503, { error: "Could not close the previous checkout safely. No new payment was started." });
    }

    const planId = plan === "premium" ? cfg.premiumPlanId : cfg.fullPlanId;
    const expectedAmount = plan === "premium" ? 14900 : 29900;
    if (!planId) return json(503, { error: "The selected Razorpay plan is not configured. Paid checkout remains locked." });
    const planResponse = await razorpayRequest(cfg, "/plans/" + encodeURIComponent(planId));
    if (!planResponse.ok) return json(503, { error: "Razorpay plan could not be verified. Paid checkout is unavailable." });
    const razorPlan = await planResponse.json();
    if (razorPlan?.item?.amount !== expectedAmount ||
        razorPlan?.item?.currency !== "INR" ||
        razorPlan?.period !== "monthly" ||
        Number(razorPlan?.interval) !== 1) {
      return json(503, { error: "Configured Razorpay plan does not match the advertised monthly INR price. Checkout is blocked." });
    }

    const createResponse = await razorpayRequest(cfg, "/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId,
        total_count: 120,
        quantity: 1,
        customer_notify: true,
        notes: { applyzem_user_id: user.id, applyzem_plan: plan }
      })
    });
    if (!createResponse.ok) return json(502, { error: "Razorpay could not create the subscription. No paid access was granted." });
    const subscription = await createResponse.json();
    if (typeof subscription?.id !== "string") return json(502, { error: "Razorpay returned an invalid subscription response." });

    const saved = await supabaseRequest(cfg, "/rest/v1/subscription_checkout_sessions", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        user_id: user.id,
        plan,
        provider: "razorpay",
        provider_subscription_id: subscription.id,
        status: "created"
      })
    });
    if (!saved.ok) {
      try { await razorpayRequest(cfg, "/subscriptions/" + encodeURIComponent(subscription.id) + "/cancel", { method: "POST", body: JSON.stringify({ cancel_at_cycle_end: false }) }); } catch {}
      return json(503, { error: "The subscription could not be safely linked to your account. No checkout was opened." });
    }
    return json(200, {
      keyId: cfg.razorpayKeyId,
      subscriptionId: subscription.id,
      plan,
      name: "ApplyzeM",
      description: plan === "premium" ? "Premium monthly subscription" : "Full Premium monthly subscription"
    });
  } catch {
    return json(503, { error: "Secure subscription setup failed. No paid access was granted." });
  }
}
