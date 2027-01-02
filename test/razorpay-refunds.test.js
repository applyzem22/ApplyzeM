"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");

const keys = ["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","RAZORPAY_KEY_ID","RAZORPAY_KEY_SECRET","RAZORPAY_WEBHOOK_SECRET","RAZORPAY_PLAN_PREMIUM_ID","RAZORPAY_PLAN_FULL_ID"];
function setup() {
  const prior = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  Object.assign(process.env, {
    SUPABASE_URL:"https://project.supabase.co", SUPABASE_SERVICE_ROLE_KEY:"service-test",
    RAZORPAY_KEY_ID:"rzp_test_key", RAZORPAY_KEY_SECRET:"razor-secret",
    RAZORPAY_WEBHOOK_SECRET:"webhook-secret", RAZORPAY_PLAN_PREMIUM_ID:"plan-premium",
    RAZORPAY_PLAN_FULL_ID:"plan-full"
  });
  return () => keys.forEach(k => prior[k] === undefined ? delete process.env[k] : process.env[k] = prior[k]);
}
const signature = raw => createHmac("sha256","webhook-secret").update(raw).digest("hex");

test("full Razorpay refund is verified with Razorpay and committed through idempotent RPC", async () => {
  const restore=setup(), previous=global.fetch, calls=[];
  const raw=JSON.stringify({event:"payment.refunded",payload:{payment:{entity:{id:"pay-1"}}}});
  global.fetch=async(url,options={})=>{
    calls.push({url:String(url),options});
    if(String(url).endsWith("/v1/payments/pay-1")) return new Response(JSON.stringify({
      id:"pay-1",subscription_id:"sub-1",amount:14900,amount_refunded:14900,currency:"INR"
    }));
    if(String(url).endsWith("/rest/v1/rpc/process_razorpay_refund_event")) {
      const body=JSON.parse(options.body);
      assert.equal(body.p_event_id,"refund-evt-1");
      assert.equal(body.p_subscription_id,"sub-1");
      assert.equal(body.p_payment_id,"pay-1");
      assert.equal(body.p_amount,14900);
      assert.equal(body.p_amount_refunded,14900);
      return new Response(JSON.stringify([{processed:true,duplicate:false,reason:"full_refund_entitlement_revoked"}]));
    }
    throw new Error("Unexpected request "+url);
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{
      method:"POST",headers:{"x-razorpay-signature":signature(raw),"x-razorpay-event-id":"refund-evt-1"},body:raw
    }));
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.status,"full_refund_entitlement_revoked");
    assert.equal(calls.length,2);
  } finally { global.fetch=previous; restore(); }
});

test("partial Razorpay refund is recorded without entitlement reversal", async () => {
  const restore=setup(), previous=global.fetch;
  const raw=JSON.stringify({event:"payment.refunded",payload:{payment:{entity:{id:"pay-2"}}}});
  global.fetch=async(url,options={})=>{
    if(String(url).endsWith("/v1/payments/pay-2")) return new Response(JSON.stringify({
      id:"pay-2",subscription_id:"sub-1",amount:14900,amount_refunded:5000,currency:"INR"
    }));
    if(String(url).endsWith("/rest/v1/rpc/process_razorpay_refund_event")) {
      const body=JSON.parse(options.body);
      assert.equal(body.p_amount_refunded,5000);
      return new Response(JSON.stringify([{processed:true,duplicate:false,reason:"partial_refund_recorded"}]));
    }
    throw new Error("Unexpected request "+url);
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{
      method:"POST",headers:{"x-razorpay-signature":signature(raw),"x-razorpay-event-id":"refund-evt-2"},body:raw
    }));
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.status,"partial_refund_recorded");
  } finally { global.fetch=previous; restore(); }
});

test("Razorpay refund verification failure returns 503 so the provider can retry", async () => {
  const restore=setup(), previous=global.fetch;
  const raw=JSON.stringify({event:"payment.refunded",payload:{payment:{entity:{id:"pay-3"}}}});
  global.fetch=async()=>new Response("{}",{status:502});
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{
      method:"POST",headers:{"x-razorpay-signature":signature(raw),"x-razorpay-event-id":"refund-evt-3"},body:raw
    }));
    assert.equal(response.status,503);
  } finally { global.fetch=previous; restore(); }
});
