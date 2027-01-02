"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");

const keys = ["SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY"];
function setup() {
  const prior = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  Object.assign(process.env, {
    SUPABASE_URL:"https://project.supabase.co",
    SUPABASE_ANON_KEY:"anon-test",
    SUPABASE_SERVICE_ROLE_KEY:"service-test"
  });
  return () => keys.forEach(k => prior[k] === undefined ? delete process.env[k] : process.env[k] = prior[k]);
}
const request = (token="user-token") => new Request("https://example.test/api/subscription-status", {
  method:"GET", headers: token ? { authorization:"Bearer "+token } : {}
});

test("subscription status requires a verified Supabase session", async () => {
  const restore=setup(), prior=global.fetch; let calls=0;
  global.fetch=async()=>{calls++;return new Response("{}",{status:401});};
  try {
    const {default:handler}=await import("../netlify/functions/subscription-status.mjs");
    const response=await handler(request());
    assert.equal(response.status,401);
    assert.equal(calls,1);
  } finally { global.fetch=prior; restore(); }
});

test("subscription status returns authenticated plan and UTC daily usage", async () => {
  const restore=setup(), prior=global.fetch; const urls=[];
  global.fetch=async url=>{
    const value=String(url); urls.push(value);
    if(value.endsWith("/auth/v1/user")) return new Response(JSON.stringify({id:"user-1"}));
    if(value.includes("/rest/v1/user_subscriptions?")) {
      assert.ok(value.includes("user_id=eq.user-1"));
      return new Response(JSON.stringify([{
        plan:"premium",status:"active",current_period_start:"2027-01-01T00:00:00.000Z",
        current_period_end:"2027-02-01T00:00:00.000Z",cancel_at_period_end:false
      }]));
    }
    if(value.includes("/rest/v1/subscription_daily_usage?")) {
      assert.ok(value.includes("user_id=eq.user-1"));
      assert.ok(value.includes("usage_date=eq."));
      return new Response(JSON.stringify([{jobs_used:2}]));
    }
    throw new Error("Unexpected request "+value);
  };
  try {
    const {default:handler}=await import("../netlify/functions/subscription-status.mjs");
    const response=await handler(request());
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.plan,"premium");
    assert.equal(result.dailyLimit,3);
    assert.equal(result.jobsUsed,2);
    assert.equal(result.status,"active");
    assert.equal(urls.length,3);
  } finally { global.fetch=prior; restore(); }
});

test("expired paid entitlement safely reports the Free plan", async () => {
  const restore=setup(), prior=global.fetch;
  global.fetch=async url=>{
    const value=String(url);
    if(value.endsWith("/auth/v1/user")) return new Response(JSON.stringify({id:"user-2"}));
    if(value.includes("/rest/v1/user_subscriptions?")) return new Response(JSON.stringify([{
      plan:"full",status:"active",current_period_end:"2026-01-01T00:00:00.000Z"
    }]));
    if(value.includes("/rest/v1/subscription_daily_usage?")) return new Response(JSON.stringify([{jobs_used:1}]));
    throw new Error("Unexpected request "+value);
  };
  try {
    const {default:handler}=await import("../netlify/functions/subscription-status.mjs");
    const response=await handler(request());
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.plan,"free");
    assert.equal(result.dailyLimit,1);
    assert.equal(result.currentPeriodEnd,null);
  } finally { global.fetch=prior; restore(); }
});

 
test("subscription status identifies a chargeback hold and keeps paid quota locked", async () => {
  const restore=setup(), prior=global.fetch;
  global.fetch=async url=>{
    const value=String(url);
    if(value.endsWith("/auth/v1/user")) return new Response(JSON.stringify({id:"user-dispute"}));
    if(value.includes("/rest/v1/user_subscriptions?")) return new Response(JSON.stringify([{
      plan:"premium",status:"pending",dispute_hold:true,current_period_end:"2027-02-01T00:00:00.000Z"
    }]));
    if(value.includes("/rest/v1/subscription_daily_usage?")) return new Response(JSON.stringify([{jobs_used:2}]));
    throw new Error("Unexpected request "+value);
  };
  try {
    const {default:handler}=await import("../netlify/functions/subscription-status.mjs");
    const response=await handler(request());
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.plan,"free");
    assert.equal(result.disputeHold,true);
    assert.equal(result.status,"dispute_review");
    assert.equal(result.dailyLimit,1);
  } finally { global.fetch=prior; restore(); }
});
