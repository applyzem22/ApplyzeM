import { createHmac, timingSafeEqual } from "node:crypto";

export const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
export function config() {
  return {
    supabaseUrl: (process.env.SUPABASE_URL || "").replace(/\\/+$/, ""),
    anonKey: process.env.SUPABASE_ANON_KEY || "",
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || "",
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || "",
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
    premiumPlanId: process.env.RAZORPAY_PLAN_PREMIUM_ID || "",
    fullPlanId: process.env.RAZORPAY_PLAN_FULL_ID || ""
  };
}
export async function verifiedUser(request, cfg) {
  const match = (request.headers.get("authorization") || "").match(/^Bearer\\s+(.+)$/i);
  if (!match || match[1].length > 8192) return null;
  const response = await fetch(cfg.supabaseUrl + "/auth/v1/user", {
    headers: { apikey: cfg.anonKey, Authorization: "Bearer " + match[1] },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) return null;
  const user = await response.json();
  return typeof user?.id === "string" ? user : null;
}
export async function supabaseRequest(cfg, path, options = {}) {
  return fetch(cfg.supabaseUrl + path, {
    ...options,
    headers: {
      apikey: cfg.serviceKey,
      Authorization: "Bearer " + cfg.serviceKey,
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(10000)
  });
}
export function safeEqualHex(expected, received) {
  if (typeof received !== "string" || !/^[a-f0-9]{64}$/i.test(received)) return false;
  const a = Buffer.from(expected, "hex"), b = Buffer.from(received, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
export function hmacHex(secret, message) {
  return createHmac("sha256", secret).update(message).digest("hex");
}
export async function razorpayRequest(cfg, path, options = {}) {
  const auth = Buffer.from(cfg.razorpayKeyId + ":" + cfg.razorpayKeySecret).toString("base64");
  return fetch("https://api.razorpay.com/v1" + path, {
    ...options,
    headers: {
      Authorization: "Basic " + auth,
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(12000)
  });
}
