"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");

const keys = ["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","RAZORPAY_KEY_ID","RAZORPAY_KEY_SECRET","RAZORPAY_WEBHOOK_SECRET","RAZORPAY_PLAN_PREMIUM_ID","RAZORPAY_PLAN_FULL_ID"];
function setup() {
  const prior = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  Object.assign(process.env, {
    SUPABASE_URL:"https://project.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"service-test",
    RAZORPAY_KEY_ID:"rzp_test_key",RAZORPAY_KEY_SECRET:"razor-secret",
    RAZORPAY_WEBHOOK_SECRET:"webhook-secret",RAZORPAY_PLAN_PREMIUM_ID:"plan-premium",
    RAZORPAY_PLAN_FULL_ID:"plan-full"
  });
  return () => keys.forEach(k => prior[k] === undefined ? delete process.env[k] : process.env[k] = prior[k]);
}
const signature = raw => createHmac("sha256","webhook-secret").update(raw).digest("hex");

test("Razorpay dispute webhook verifies dispute, payment and subscription before recording", async () => {
  const restore=setup(), previous=global.fetch, calls=[];
  const raw=JSON.stringify({
    event:"payment.dispute.created",
    payload:{
      payment:{entity:{id:"pay-1"}},
      dispute:{entity:{id:"disp-1",payment_id:"pay-1"}}
    }
  });
  global.fetch=async(url,options={})=>{
    const value=String(url); calls.push({url:value,options});
    if(value.endsWith("/v1/disputes/disp-1")) return new Response(JSON.stringify({
      id:"disp-1",payment_id:"pay-1",amount:14900,currency:"INR",amount_deducted:0,
      status:"open",reason_code:"fraud",phase:"chargeback",respond_by:1893456000
    }));
    if(value.endsWith("/v1/payments/pay-1")) return new Response(JSON.stringify({
      id:"pay-1",currency:"INR",subscription_id:"sub-1"
    }));
    if(value.endsWith("/v1/subscriptions/sub-1")) return new Response(JSON.stringify({
      id:"sub-1",plan_id:"plan-premium",status:"active"
    }));
    if(value.endsWith("/rest/v1/rpc/process_razorpay_dispute_event")) {
      const body=JSON.parse(options.body);
      assert.equal(body.p_event_id,"disp-event-1");
      assert.equal(body.p_dispute_id,"disp-1");
      assert.equal(body.p_payment_id,"pay-1");
      assert.equal(body.p_subscription_id,"sub-1");
      assert.equal(body.p_subscription_status,"active");
      assert.equal(body.p_status,"open");
      assert.equal(body.p_amount,14900);
      assert.equal(body.p_currency,"INR");
      assert.equal(body.p_amount_deducted,0);
      return new Response(JSON.stringify([{processed:true,duplicate:false,reason:"dispute_open"}]));
    }
    throw new Error("Unexpected request "+value);
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{
      method:"POST",headers:{"x-razorpay-signature":signature(raw),"x-razorpay-event-id":"disp-event-1"},body:raw
    }));
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.status,"dispute_open");
    assert.equal(calls.length,4);
  } finally { global.fetch=previous; restore(); }
});

test("dispute webhook provider failures return retryable 503", async () => {
  const restore=setup(), previous=global.fetch;
  const raw=JSON.stringify({
    event:"payment.dispute.created",
    payload:{dispute:{entity:{id:"disp-2"}}}
  });
  global.fetch=async()=>new Response("{}",{status:502});
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{
      method:"POST",headers:{"x-razorpay-signature":signature(raw),"x-razorpay-event-id":"disp-event-2"},body:raw
    }));
    assert.equal(response.status,503);
  } finally { global.fetch=previous; restore(); }
});
