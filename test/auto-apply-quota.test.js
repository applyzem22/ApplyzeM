"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");

const keys=["SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY"];
function setup(){
  const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  Object.assign(process.env,{
    SUPABASE_URL:"https://project.supabase.co",
    SUPABASE_ANON_KEY:"anon-test",
    SUPABASE_SERVICE_ROLE_KEY:"service-test"
  });
  return ()=>keys.forEach(k=>prior[k]===undefined?delete process.env[k]:process.env[k]=prior[k]);
}
const request=(body={jobId:"job-123"},token="user-token")=>new Request("https://example.test/api/auto-apply-quota",{
  method:"POST",headers:token?{authorization:"Bearer "+token,"content-type":"application/json"}:{"content-type":"application/json"},
  body:JSON.stringify(body)
});

test("Auto-Apply quota rejects unauthenticated users before reserving capacity",async()=>{
  const restore=setup(),prior=global.fetch;let calls=0;
  global.fetch=async()=>{calls++;return new Response("{}",{status:401});};
  try{
    const {default:handler}=await import("../netlify/functions/auto-apply-quota.mjs");
    const response=await handler(request());
    assert.equal(response.status,401);
    assert.equal(calls,1);
  }finally{global.fetch=prior;restore();}
});

test("Auto-Apply quota validates job IDs before making provider calls",async()=>{
  const restore=setup(),prior=global.fetch;let calls=0;
  global.fetch=async()=>{calls++;throw new Error("Must not call provider");};
  try{
    const {default:handler}=await import("../netlify/functions/auto-apply-quota.mjs");
    const response=await handler(request({jobId:""}));
    assert.equal(response.status,400);
    assert.equal(calls,0);
  }finally{global.fetch=prior;restore();}
});

test("Auto-Apply quota verifies account identity and atomically reserves the requested job",async()=>{
  const restore=setup(),prior=global.fetch,calls=[];
  global.fetch=async(url,options={})=>{
    const value=String(url);calls.push({url:value,options});
    if(value.endsWith("/auth/v1/user")){
      assert.equal(options.headers.Authorization,"Bearer user-token");
      assert.equal(options.headers.apikey,"anon-test");
      return new Response(JSON.stringify({id:"user-1"}));
    }
    if(value.endsWith("/rest/v1/rpc/consume_auto_apply_quota")){
      assert.equal(options.headers.Authorization,"Bearer service-test");
      assert.deepEqual(JSON.parse(options.body),{p_user_id:"user-1",p_job_id:"job-123"});
      return new Response(JSON.stringify([{
        allowed:true,plan:"premium",jobs_used:2,daily_limit:3,reason:"reserved"
      }]));
    }
    throw new Error("Unexpected request "+value);
  };
  try{
    const {default:handler}=await import("../netlify/functions/auto-apply-quota.mjs");
    const response=await handler(request());
    const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.allowed,true);
    assert.equal(result.plan,"premium");
    assert.equal(result.jobsUsed,2);
    assert.equal(result.dailyLimit,3);
    assert.equal(calls.length,2);
  }finally{global.fetch=prior;restore();}
});

test("Auto-Apply quota fails closed when the atomic reservation service is unavailable",async()=>{
  const restore=setup(),prior=global.fetch;
  global.fetch=async url=>{
    if(String(url).endsWith("/auth/v1/user"))return new Response(JSON.stringify({id:"user-1"}));
    return new Response("{}",{status:503});
  };
  try{
    const {default:handler}=await import("../netlify/functions/auto-apply-quota.mjs");
    const response=await handler(request());
    const result=await response.json();
    assert.equal(response.status,503);
    assert.match(result.error,/No application slot was reserved/);
  }finally{global.fetch=prior;restore();}
});
