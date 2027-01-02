"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");

const envKeys = [
  "SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY",
  "RAZORPAY_KEY_ID","RAZORPAY_KEY_SECRET","RAZORPAY_WEBHOOK_SECRET",
  "RAZORPAY_PLAN_PREMIUM_ID","RAZORPAY_PLAN_FULL_ID"
];
function setupEnv() {
  const prior = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  Object.assign(process.env, {
    SUPABASE_URL:"https://project.supabase.co",
    SUPABASE_ANON_KEY:"anon-test",
    SUPABASE_SERVICE_ROLE_KEY:"service-test",
    RAZORPAY_KEY_ID:"rzp_test_key",
    RAZORPAY_KEY_SECRET:"razor-secret",
    RAZORPAY_WEBHOOK_SECRET:"webhook-secret",
    RAZORPAY_PLAN_PREMIUM_ID:"plan-premium",
    RAZORPAY_PLAN_FULL_ID:"plan-full"
  });
  return () => envKeys.forEach(key => prior[key] === undefined ? delete process.env[key] : process.env[key] = prior[key]);
}
const authRequest = (url, body) => new Request(url, {
  method:"POST",
  headers:{ authorization:"Bearer user-token", "content-type":"application/json" },
  body:JSON.stringify(body)
});
const hmac = (secret, value) => createHmac("sha256",secret).update(value).digest("hex");

test("Razorpay checkout rejects unauthenticated users before creating a subscription", async () => {
  const restore=setupEnv(), prior=global.fetch; let calls=0;
  global.fetch=async()=>{calls++;return new Response("{}",{status:401});};
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-subscription.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-subscription",{method:"POST",headers:{"content-type":"application/json"},body:'{"plan":"premium"}'}));
    assert.equal(response.status,401); assert.equal(calls,0);
  } finally { global.fetch=prior; restore(); }
});

test("Razorpay checkout verifies exact monthly INR plan price before creating subscription", async () => {
  const restore=setupEnv(), prior=global.fetch; const calls=[];
  global.fetch=async(url,options={})=>{
    calls.push(String(url));
    if(String(url).endsWith("/auth/v1/user"))return new Response(JSON.stringify({id:"user-1"}));
    if(String(url).includes("/rest/v1/user_subscriptions?"))return new Response("[]");
    if(String(url).includes("/rest/v1/subscription_checkout_sessions?"))return new Response("[]");
    if(String(url).endsWith("/v1/plans/plan-premium"))return new Response(JSON.stringify({item:{amount:14800,currency:"INR"},period:"monthly",interval:1}));
    throw new Error("Subscription must not be created for mismatched plan");
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-subscription.mjs");
    const response=await handler(authRequest("https://example.test/api/razorpay-subscription",{plan:"premium"}));
    assert.equal(response.status,503); assert.equal(calls.length,4);
  } finally { global.fetch=prior; restore(); }
});

test("Razorpay checkout creates subscription only after validating the plan and persists its account link", async () => {
  const restore=setupEnv(), prior=global.fetch; const calls=[];
  global.fetch=async(url,options={})=>{
    calls.push({url:String(url),options});
    if(String(url).endsWith("/auth/v1/user"))return new Response(JSON.stringify({id:"user-1",email:"a@example.com"}));
    if(String(url).includes("/rest/v1/user_subscriptions?"))return new Response("[]");
    if(String(url).includes("/rest/v1/subscription_checkout_sessions?"))return new Response("[]");
    if(String(url).endsWith("/v1/plans/plan-premium"))return new Response(JSON.stringify({item:{amount:14900,currency:"INR"},period:"monthly",interval:1}));
    if(String(url).endsWith("/v1/subscriptions")) {
      const body=JSON.parse(options.body); assert.equal(body.plan_id,"plan-premium"); assert.equal(body.total_count,120);
      assert.equal(body.notes.applyzem_user_id,"user-1");
      return new Response(JSON.stringify({id:"sub-1"}));
    }
    if(String(url).endsWith("/rest/v1/subscription_checkout_sessions")) {
      const row=JSON.parse(options.body); assert.equal(row.user_id,"user-1"); assert.equal(row.provider_subscription_id,"sub-1");
      return new Response("[]",{status:201});
    }
    throw new Error("Unexpected request "+url);
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-subscription.mjs");
    const response=await handler(authRequest("https://example.test/api/razorpay-subscription",{plan:"premium"}));
    const data=await response.json(); assert.equal(response.status,200);
    assert.equal(data.subscriptionId,"sub-1"); assert.equal(data.keyId,"rzp_test_key");
    assert.equal(calls.length,6);
  } finally { global.fetch=prior; restore(); }
});

test("Razorpay webhook rejects invalid signatures without calling Supabase RPC", async () => {
  const restore=setupEnv(), prior=global.fetch; let calls=0;
  global.fetch=async()=>{calls++;throw new Error("must not be called");};
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const raw=JSON.stringify({event:"subscription.activated",payload:{subscription:{entity:{id:"sub-1"}}}});
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{method:"POST",headers:{"x-razorpay-signature":"0".repeat(64),"x-razorpay-event-id":"evt-1"},body:raw}));
    assert.equal(response.status,401); assert.equal(calls,0);
  } finally { global.fetch=prior; restore(); }
});

test("Razorpay webhook fetches authoritative subscription state and calls idempotent database RPC", async () => {
  const restore=setupEnv(), prior=global.fetch; const calls=[];
  const raw=JSON.stringify({event:"subscription.activated",payload:{subscription:{entity:{id:"sub-1"}}}});
  global.fetch=async(url,options={})=>{
    calls.push({url:String(url),options});
    if(String(url).endsWith("/v1/subscriptions/sub-1"))return new Response(JSON.stringify({
      id:"sub-1",plan_id:"plan-premium",status:"active",customer_id:"cust-1",
      current_start:1893456000,current_end:1896134400
    }));
    if(String(url).endsWith("/rest/v1/rpc/process_razorpay_subscription_event")) {
      const body=JSON.parse(options.body); assert.equal(body.p_event_id,"evt-1");
      assert.equal(body.p_subscription_id,"sub-1"); assert.equal(body.p_event_type,"subscription.activated");
      assert.equal(body.p_current_start,"2030-01-01T00:00:00.000Z");
      return new Response(JSON.stringify([{processed:true,duplicate:false,reason:"processed"}]));
    }
    throw new Error("Unexpected request "+url);
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{
      method:"POST",headers:{"x-razorpay-signature":hmac("webhook-secret",raw),"x-razorpay-event-id":"evt-1"},body:raw
    }));
    assert.equal(response.status,200); assert.equal(calls.length,2);
  } finally { global.fetch=prior; restore(); }
});

test("Razorpay checkout signature verification is account-scoped and does not activate entitlements itself", async () => {
  const restore=setupEnv(), prior=global.fetch; const calls=[];
  const signature=hmac("razor-secret","pay-1|sub-1");
  global.fetch=async(url,options={})=>{
    calls.push({url:String(url),options});
    if(String(url).endsWith("/auth/v1/user"))return new Response(JSON.stringify({id:"user-1"}));
    if(String(url).includes("/rest/v1/subscription_checkout_sessions?"))return new Response(JSON.stringify([{id:"session-1",status:"created"}]));
    if(String(url).includes("/rest/v1/subscription_checkout_sessions?id=")) {
      const patch=JSON.parse(options.body); assert.equal(patch.status,"checkout_verified");
      return new Response(null,{status:204});
    }
    throw new Error("Unexpected request "+url);
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-verify.mjs");
    const response=await handler(authRequest("https://example.test/api/razorpay-verify",{
      razorpay_payment_id:"pay-1",razorpay_subscription_id:"sub-1",razorpay_signature:signature
    }));
    const result=await response.json(); assert.equal(response.status,200);
    assert.equal(result.verified,true); assert.equal(result.activationPending,true);
    assert.equal(calls.length,3);
  } finally { global.fetch=prior; restore(); }
});


test("stale activation webhook is acknowledged when authoritative subscription is no longer active", async () => {
  const restore=setupEnv(), prior=global.fetch; const raw=JSON.stringify({
    event:"subscription.activated",payload:{subscription:{entity:{id:"sub-1"}}}
  });
  global.fetch=async url => {
    assert.ok(String(url).endsWith("/v1/subscriptions/sub-1"));
    return new Response(JSON.stringify({
      id:"sub-1",plan_id:"plan-premium",status:"cancelled",
      current_start:1893456000,current_end:1896134400
    }));
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{
      method:"POST",headers:{"x-razorpay-signature":hmac("webhook-secret",raw),"x-razorpay-event-id":"evt-stale"},body:raw
    }));
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.ignored,true);
    assert.equal(result.reason,"subscription_not_active");
  } finally { global.fetch=prior; restore(); }
});


test("transient non-active subscription state remains retryable", async () => {
  const restore=setupEnv(), prior=global.fetch; const raw=JSON.stringify({
    event:"subscription.activated",payload:{subscription:{entity:{id:"sub-1"}}}
  });
  global.fetch=async url => {
    assert.ok(String(url).endsWith("/v1/subscriptions/sub-1"));
    return new Response(JSON.stringify({
      id:"sub-1",plan_id:"plan-premium",status:"created"
    }));
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-webhook.mjs");
    const response=await handler(new Request("https://example.test/api/razorpay-webhook",{
      method:"POST",headers:{"x-razorpay-signature":hmac("webhook-secret",raw),"x-razorpay-event-id":"evt-transient"},body:raw
    }));
    assert.equal(response.status,503);
  } finally { global.fetch=prior; restore(); }
});

 
test("Razorpay checkout blocks a second paid subscription for the same account", async () => {
  const restore=setupEnv(), prior=global.fetch; let calls=0;
  global.fetch=async url=>{
    calls++;
    const value=String(url);
    if(value.endsWith("/auth/v1/user")) return new Response(JSON.stringify({id:"user-1"}));
    if(value.includes("/rest/v1/user_subscriptions?")) return new Response(JSON.stringify([{
      provider:"razorpay",status:"active",current_period_end:"2027-02-01T00:00:00.000Z"
    }]));
    throw new Error("Checkout should stop before creating another subscription");
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-subscription.mjs");
    const response=await handler(authRequest("https://example.test/api/razorpay-subscription",{plan:"full"}));
    assert.equal(response.status,409);
    assert.equal(calls,2);
  } finally { global.fetch=prior; restore(); }
});

test("Razorpay checkout reuses an existing created subscription instead of creating a duplicate", async () => {
  const restore=setupEnv(), prior=global.fetch; const calls=[];
  global.fetch=async url=>{
    const value=String(url); calls.push(value);
    if(value.endsWith("/auth/v1/user")) return new Response(JSON.stringify({id:"user-1"}));
    if(value.includes("/rest/v1/user_subscriptions?")) return new Response("[]");
    if(value.includes("/rest/v1/subscription_checkout_sessions?")) return new Response(JSON.stringify([{
      plan:"premium",provider_subscription_id:"sub-existing",status:"created"
    }]));
    if(value.endsWith("/v1/subscriptions/sub-existing")) return new Response(JSON.stringify({
      id:"sub-existing",plan_id:"plan-premium",status:"created"
    }));
    throw new Error("A duplicate subscription must not be created");
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-subscription.mjs");
    const response=await handler(authRequest("https://example.test/api/razorpay-subscription",{plan:"premium"}));
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.reused,true);
    assert.equal(result.subscriptionId,"sub-existing");
    assert.equal(calls.length,4);
  } finally { global.fetch=prior; restore(); }
});

 
test("payment verification rejects a closed checkout even with a valid signature", async () => {
  const restore=setupEnv(), prior=global.fetch; let calls=0;
  global.fetch=async url=>{
    calls++;
    if(String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({id:"user-1"}));
    if(String(url).includes("/rest/v1/subscription_checkout_sessions?")) {
      return new Response(JSON.stringify([{id:"session-1",status:"cancelled"}]));
    }
    throw new Error("Closed checkout must not be patched");
  };
  try {
    const {default:handler}=await import("../netlify/functions/razorpay-verify.mjs");
    const response=await handler(authRequest("https://example.test/api/razorpay-verify",{
      razorpay_payment_id:"pay-1",razorpay_subscription_id:"sub-1",
      razorpay_signature:hmac("razor-secret","pay-1|sub-1")
    }));
    assert.equal(response.status,409);
    assert.equal(calls,2);
  } finally { global.fetch=prior; restore(); }
});
