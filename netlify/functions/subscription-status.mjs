import { json, config, verifiedUser, supabaseRequest } from "./_razorpay-common.mjs";

export default async function handler(request) {
  if (request.method !== "GET") return json(405, { error: "Method not allowed." });
  const cfg = config();
  if (!cfg.supabaseUrl || !cfg.anonKey || !cfg.serviceKey) {
    return json(503, { error: "Subscription status is not configured." });
  }
  try {
    const user = await verifiedUser(request, cfg);
    if (!user) return json(401, { error: "Sign in to view your subscription." });

    const today = new Date().toISOString().slice(0, 10);
    const [subscriptionResponse, usageResponse] = await Promise.all([
      supabaseRequest(cfg,
        "/rest/v1/user_subscriptions?user_id=eq." + encodeURIComponent(user.id) +
        "&select=plan,status,current_period_start,current_period_end,cancel_at_period_end,dispute_hold&limit=1"),
      supabaseRequest(cfg,
        "/rest/v1/subscription_daily_usage?user_id=eq." + encodeURIComponent(user.id) +
        "&usage_date=eq." + today + "&select=jobs_used&limit=1")
    ]);
    if (!subscriptionResponse.ok || !usageResponse.ok) {
      return json(503, { error: "Subscription status could not be loaded. Please try again." });
    }
    const subscriptions = await subscriptionResponse.json();
    const usageRows = await usageResponse.json();
    const row = Array.isArray(subscriptions) ? subscriptions[0] : null;
    const usage = Array.isArray(usageRows) ? usageRows[0] : null;
    const periodEnd = row?.current_period_end ? Date.parse(row.current_period_end) : 0;
    const currentlyActive = row?.status === "active" && (!periodEnd || periodEnd > Date.now());
    const plan = currentlyActive && ["premium", "full"].includes(row?.plan) ? row.plan : "free";
    const dailyLimit = plan === "premium" ? 3 : plan === "full" ? 2147483647 : 1;
    const jobsUsed = Number.isSafeInteger(Number(usage?.jobs_used)) && Number(usage?.jobs_used) >= 0
      ? Number(usage.jobs_used) : 0;
    return json(200, {
      plan,
      status: plan === "free" ? (row?.dispute_hold ? "dispute_review" : "free") : row.status,
      disputeHold: Boolean(row?.dispute_hold),
      dailyLimit,
      jobsUsed,
      currentPeriodEnd: plan === "free" ? null : row.current_period_end,
      cancelAtPeriodEnd: plan !== "free" && Boolean(row.cancel_at_period_end)
    });
  } catch {
    return json(503, { error: "Subscription status could not be loaded. Please try again." });
  }
}
