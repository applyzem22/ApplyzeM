import { json, config, verifiedUser, supabaseRequest, hmacHex, safeEqualHex } from "./_razorpay-common.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });
  const cfg = config();
  if (!cfg.supabaseUrl || !cfg.anonKey || !cfg.serviceKey || !cfg.razorpayKeySecret) {
    return json(503, { error: "Secure payment verification is not configured." });
  }
  let body;
  try { body = await request.json(); } catch { return json(400, { error: "Invalid payment response." }); }
  const subscriptionId = typeof body?.razorpay_subscription_id === "string" ? body.razorpay_subscription_id : "";
  const paymentId = typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id : "";
  const signature = typeof body?.razorpay_signature === "string" ? body.razorpay_signature : "";
  if (!subscriptionId || !paymentId || !signature ||
      subscriptionId.length > 100 || paymentId.length > 100) {
    return json(400, { error: "Incomplete Razorpay payment response." });
  }
  try {
    const user = await verifiedUser(request, cfg);
    if (!user) return json(401, { error: "Sign in again to verify this subscription." });
    const lookup = await supabaseRequest(cfg,
      "/rest/v1/subscription_checkout_sessions?provider_subscription_id=eq." +
      encodeURIComponent(subscriptionId) + "&user_id=eq." + encodeURIComponent(user.id) +
      "&select=id,status&limit=1");
    if (!lookup.ok) return json(503, { error: "Could not verify the subscription account link." });
    const rows = await lookup.json();
    if (!Array.isArray(rows) || !rows.length) return json(403, { error: "This subscription does not belong to the signed-in account." });
    if (!["created", "checkout_verified"].includes(rows[0].status)) {
      return json(409, { error: "This checkout is no longer awaiting payment verification. Refresh your subscription status." });
    }

    const expected = hmacHex(cfg.razorpayKeySecret, paymentId + "|" + subscriptionId);
    if (!safeEqualHex(expected, signature)) return json(401, { error: "Razorpay payment signature is invalid." });

    const updated = await supabaseRequest(cfg,
      "/rest/v1/subscription_checkout_sessions?id=eq." + encodeURIComponent(rows[0].id) + "&status=eq.created",
      { method: "PATCH", body: JSON.stringify({ status: "checkout_verified", checkout_verified_at: new Date().toISOString(), updated_at: new Date().toISOString() }) });
    if (!updated.ok) return json(503, { error: "Payment response was verified, but its checkout record could not be updated. Paid access remains locked." });
    return json(200, {
      verified: true,
      activationPending: true,
      message: "Payment response verified. Your paid plan will activate after Razorpay confirms the subscription webhook."
    });
  } catch {
    return json(503, { error: "Payment verification could not be completed securely." });
  }
}
