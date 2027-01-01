"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const {detectPlatform,getPlatformCapabilities,validateCandidate,evaluateJobRisk,resolveRiskPermission,buildApplicationPlan}=require("../application-engine");
test("rejects employer URLs that embed credentials",()=>{
 const plan=buildApplicationPlan([{id:"bad",url:"https://user:password@careers.example.com/jobs/1",matchScore:99}],{fullName:"Aryan",email:"aryan@example.com"},{threshold:75});
 assert.equal(plan.eligibleCount,0);
});
test("detects supported job platforms and direct employer sites",()=>{assert.equal(detectPlatform("https://www.linkedin.com/jobs/view/1"),"linkedin");assert.equal(detectPlatform("https://in.indeed.com/viewjob?jk=1"),"indeed");assert.equal(detectPlatform("https://www.naukri.com/job-listings/1"),"naukri");assert.equal(detectPlatform("https://www.foundit.in/srp/1"),"foundit");assert.equal(detectPlatform("https://careers.example.com/jobs/1"),"direct");assert.equal(detectPlatform("javascript:alert(1)"),"unknown");});
test("requires verified identity fields and validates contact details",()=>{assert.deepEqual(validateCandidate({}),{valid:false,missing:["fullName","email"],invalid:[]});assert.equal(validateCandidate({fullName:"Aryan",email:"aryan@example.com"}).valid,true);assert.deepEqual(validateCandidate({fullName:"Aryan",email:"bad",phone:"abc"}).invalid,["email","phone"]);});
test("flags explicit fee requests and gives transparent reasons",()=>{const risk=evaluateJobRisk({company:"Acme",description:"Pay a registration fee to get a guaranteed job",url:"https://acme.example/jobs/1"});assert.equal(risk.level,"high");assert.equal(risk.permissionRequired,true);assert.ok(risk.reasons.some(x=>x.includes("fee")));assert.ok(risk.disclaimer.includes("not proof"));});
test("suspicious job remains blocked until explicit per-job permission",()=>{const item={status:"risk-review-required",risk:{permissionRequired:true},submissionEnabled:false};assert.equal(resolveRiskPermission(item,false).status,"risk-review-required");assert.equal(resolveRiskPermission(item,false).userPermissionGranted,false);const approved=resolveRiskPermission(item,true);assert.equal(approved.userPermissionGranted,true);assert.equal(approved.submissionEnabled,false);});
test("clean job does not require suspicious-job permission",()=>{const risk=evaluateJobRisk({company:"Acme Ltd",description:"Apply through our official careers page.",url:"https://careers.acme.example/jobs/1"});assert.equal(risk.permissionRequired,false);});
test("builds deduplicated threshold plan and pauses risky jobs",()=>{const jobs=[{id:"a",url:"https://www.linkedin.com/jobs/view/1",matchScore:82,company:"Acme",description:"Pay a registration fee"},{id:"a-duplicate",url:"https://www.linkedin.com/jobs/view/1#apply",matchScore:90},{id:"b",url:"https://careers.example.com/job/2",matchScore:74},{id:"c",url:"https://in.indeed.com/viewjob?jk=3",matchScore:78,company:"Good Co",description:"Apply on official site"}];const plan=buildApplicationPlan(jobs,{fullName:"Aryan",email:"aryan@example.com"},{threshold:75});assert.equal(plan.eligibleCount,2);assert.equal(plan.riskReviewCount,1);assert.equal(plan.items[0].status,"risk-review-required");assert.equal(plan.items[0].submissionEnabled,false);assert.ok(plan.items.every(x=>x.submissionEnabled===false));});

test("recognises multiple independent job-risk signals",()=>{
 const cases=[
  [{company:"Acme",description:"Guaranteed job, 100% placement",url:"https://acme.example/jobs"},true],
  [{company:"Acme",description:"Contact only on WhatsApp",url:"https://acme.example/jobs"},true],
  [{company:"Acme",contactEmail:"recruiter@gmail.com",url:"https://acme.example/jobs"},true],
  [{company:"Confidential employer",description:"Role details",url:"https://acme.example/jobs"},true],
  [{company:"Acme",description:"Role details",url:"https://bit.ly/apply-now"},true]
 ];
 for(const [job,expected] of cases)assert.equal(evaluateJobRisk(job).permissionRequired,expected);
});
test("does not flag an explicit no-fee statement as a fee request",()=>{
 const risk=evaluateJobRisk({company:"Acme Ltd",description:"No application fee. Apply through our official careers page.",url:"https://careers.acme.example/jobs/1"});
 assert.equal(risk.reasons.some(reason=>reason.includes("money or a fee")),false);
 assert.equal(risk.permissionRequired,false);
});
test("risk permission is isolated to the individual job and never enables submission",()=>{
 const risky={id:"risky",risk:{permissionRequired:true},submissionEnabled:false};
 const clean={id:"clean",risk:{permissionRequired:false},submissionEnabled:false};
 const approved=resolveRiskPermission(risky,true);
 const untouched=resolveRiskPermission(clean,false);
 assert.equal(approved.userPermissionGranted,true);
 assert.equal(untouched.userPermissionGranted,false);
 assert.equal(approved.submissionEnabled,false);
 assert.equal(untouched.submissionEnabled,false);
});

test("recognises Greenhouse, Lever, Ashby and Workday ATS hosts",()=>{
 assert.equal(detectPlatform("https://boards.greenhouse.io/acme/jobs/1"),"greenhouse");
 assert.equal(detectPlatform("https://job-boards.greenhouse.io/acme/jobs/1"),"greenhouse");
 assert.equal(detectPlatform("https://jobs.lever.co/acme/1"),"lever");
 assert.equal(detectPlatform("https://jobs.eu.lever.co/acme/1"),"lever");
 assert.equal(detectPlatform("https://jobs.ashbyhq.com/acme/1"),"ashby");
 assert.equal(detectPlatform("https://acme.wd5.myworkdayjobs.com/en-US/jobs"),"workday");
});
test("ATS public job feeds are not misrepresented as candidate submission APIs",()=>{
 for(const platform of ["greenhouse","lever","ashby"]){
  const caps=getPlatformCapabilities(platform);
  assert.equal(caps.jobFeed,"public-documented");
  assert.equal(caps.candidateSubmissionApi,false);
 }
 assert.equal(getPlatformCapabilities("workday").candidateSubmissionApi,false);
 assert.equal(getPlatformCapabilities("workday").submissionMode,"manual-review");
});
