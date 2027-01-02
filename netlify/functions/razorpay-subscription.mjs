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
      description: plan === "premium" ? "Premium monthly subscription" : "Gold Premium monthly subscription"
    });
  } catch {
    return json(503, { error: "Secure subscription setup failed. No paid access was granted." });
  }
}
