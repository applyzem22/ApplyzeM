"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");

const keys=["SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY","RAZORPAY_KEY_ID","RAZORPAY_KEY_SECRET","RAZORPAY_PLAN_PREMIUM_ID","RAZORPAY_PLAN_FULL_ID"];
function setup(){
  const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  Object.assign(process.env,{
    SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"anon-test",SUPABASE_SERVICE_ROLE_KEY:"service-test",
    RAZORPAY_KEY_ID:"rzp_test_key",RAZORPAY_KEY_SECRET:"razor-secret",
    RAZORPAY_PLAN_PREMIUM_ID:"plan-premium",RAZORPAY_PLAN_FULL_ID:"plan-full"
  });
  return ()=>keys.forEach(k=>prior[k]===undefined?delete process.env[k]:process.env[k]=prior[k]);
}
const request=()=>new Request("https://example.test/api/razorpay-cancel-subscription",{
  method:"POST",headers:{authorization:"Bearer user-token","content-type":"application/json"},body:"{}"
});

test("subscription cancellation requires a verified signed-in account",async()=>{
  const restore=setup(),prior=global.fetch;let calls=0;
  global.fetch=async()=>{calls++;return new Response("{}",{status:401});};
  try{
    const {default:handler}=await import("../netlify/functions/razorpay-cancel-subscription.mjs");
    const response=await handler(request());
    assert.equal(response.status,401);
    assert.equal(calls,1);
  }finally{global.fetch=prior;restore();}
});

test("subscription cancellation schedules at period end and updates only the signed-in entitlement",async()=>{
  const restore=setup(),prior=global.fetch,calls=[];
  global.fetch=async(url,options={})=>{
    const value=String(url);calls.push({url:value,options});
    if(value.endsWith("/auth/v1/user"))return new Response(JSON.stringify({id:"user-1"}));
    if(value.includes("/rest/v1/user_subscriptions?user_id=eq.user-1"))return new Response(JSON.stringify([{
      provider:"razorpay",provider_subscription_id:"sub-1",status:"active",
      current_period_end:"2027-02-01T00:00:00.000Z",cancel_at_period_end:false
    }]));
    if(value.endsWith("/v1/subscriptions/sub-1"))return new Response(JSON.stringify({
      id:"sub-1",plan_id:"plan-premium",status:"active",cancel_at_cycle_end:false
    }));
    if(value.endsWith("/v1/subscriptions/sub-1/cancel")){
      assert.equal(options.method,"POST");
      assert.deepEqual(JSON.parse(options.body),{cancel_at_cycle_end:true});
      return new Response(JSON.stringify({id:"sub-1",cancel_at_cycle_end:true}));
    }
    if(value.includes("/rest/v1/user_subscriptions?user_id=eq.user-1&provider=eq.razorpay")){
      assert.equal(options.method,"PATCH");
      assert.equal(JSON.parse(options.body).cancel_at_period_end,true);
      return new Response(null,{status:204});
    }
    throw new Error("Unexpected request "+value);
  };
  try{
    const {default:handler}=await import("../netlify/functions/razorpay-cancel-subscription.mjs");
    const response=await handler(request());
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.cancelled,true);
    assert.equal(result.alreadyScheduled,false);
    assert.equal(calls.length,4);
  }finally{global.fetch=prior;restore();}
});

test("subscription cancellation is idempotent when already scheduled",async()=>{
  const restore=setup(),prior=global.fetch;let calls=0;
  global.fetch=async url=>{
    calls++;
    if(String(url).endsWith("/auth/v1/user"))return new Response(JSON.stringify({id:"user-1"}));
    if(String(url).includes("/rest/v1/user_subscriptions?"))return new Response(JSON.stringify([{
      provider:"razorpay",provider_subscription_id:"sub-1",status:"active",
      current_period_end:"2027-02-01T00:00:00.000Z",cancel_at_period_end:true
    }]));
    throw new Error("Provider cancellation must not be repeated");
  };
  try{
    const {default:handler}=await import("../netlify/functions/razorpay-cancel-subscription.mjs");
    const response=await handler(request());
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.alreadyScheduled,true);
    assert.equal(calls,2);
  }finally{global.fetch=prior;restore();}
});
