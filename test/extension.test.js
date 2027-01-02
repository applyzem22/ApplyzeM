"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const root=path.join(__dirname,"..");
test("extension rejects credential-bearing job URLs before queueing",()=>{
 const source=fs.readFileSync(path.join(root,"extension/background.js"),"utf8");
 assert.ok(source.includes("!u.username&&!u.password"));
});
test("browser assistant manifest uses minimal user-triggered permissions",()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,"extension/manifest.json"),"utf8"));
 assert.equal(manifest.manifest_version,3);
 assert.deepEqual(manifest.permissions,["activeTab","scripting","storage","tabs"]);
 assert.ok(manifest.host_permissions.includes("https://applyze-m.vercel.app/*"));
 assert.ok(manifest.content_scripts.some(item=>item.js.includes("web-bridge.js")));
});
test("browser assistant scripts parse without syntax errors",()=>{
 for(const file of ["extension/background.js","extension/popup.js","extension/web-bridge.js","extension/bridge-client.js","extension/platform-adapters.js"]){const source=fs.readFileSync(path.join(root,file),"utf8");assert.doesNotThrow(()=>new vm.Script(source,{filename:file}));}
});
test("popup has working save, profile and prepare handlers",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 assert.match(source,/addEventListener\("click",saveCurrentJob\)/);
 assert.match(source,/addEventListener\("click",prepareForm\)/);
 assert.match(source,/PROFILE_KEY/);
});
test("form preparation only fills empty basic contact fields and never submits",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 assert.match(source,/!el\.value\.trim\(\)/);
 assert.ok(source.includes('el.type!=="password"'));
 assert.match(source,/dispatchEvent\(new Event\("input"/);
 assert.doesNotMatch(source,/\.submit\(/);
 const preparation=source.split("async function submitReviewedApplication")[0];
 assert.doesNotMatch(preparation,/requestSubmit\(/);
});
test("platform adapters capture listing details without submitting forms",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 for(const platform of ["linkedin","indeed","naukri","foundit","direct"])assert.match(source,new RegExp(platform));
 assert.match(source,/applyUrl/);
});
test("form preparation separates first and last names without broad name matching",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 assert.match(source,/key:"first name"/);
 assert.match(source,/key:"last name"/);
 assert.match(source,/nameParts\.slice\(1\)\.join\(" "\)/);
 assert.doesNotMatch(source,/terms:\["full name","name"\]/);
});
test("form review reports required fields and common blockers without submitting",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 assert.match(source,/requiredMissing/);
 assert.match(source,/CAPTCHA or security check/);
 assert.match(source,/login or password field/);
 assert.match(source,/submitAvailable/);
 assert.doesNotMatch(source,/\.click\(\).*submit/i);
});
test("extension only submits after explicit confirmation and native form validation",()=>{
 const readme=fs.readFileSync(path.join(root,"extension/README.md"),"utf8");
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 assert.match(readme,/explicit confirmation/i);
 assert.match(source,/async function submitReviewedApplication/);
 assert.match(source,/confirm\("Submit the application/);
 assert.match(source,/form\.requestSubmit\(submit\)/);
 assert.match(source,/CAPTCHA or security check is present/);
 assert.match(source,/required field\(s\) are incomplete/);
 assert.doesNotMatch(source,/\.submit\(/);
});
test("ATS capability registry distinguishes public job feeds from candidate submission APIs",()=>{
 const source=fs.readFileSync(path.join(root,"extension/platform-adapters.js"),"utf8");
 for(const host of ["boards.greenhouse.io","job-boards.greenhouse.io","jobs.lever.co","jobs.eu.lever.co","jobs.ashbyhq.com","myworkdayjobs.com"])assert.ok(source.includes(host));
 assert.match(source,/candidateSubmissionApi:false/);
 assert.match(source,/public-documented/);
 assert.match(source,/site-endpoint-not-public-api/);
});
test("ATS form preparation does not claim public API submission or submit forms",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 assert.match(source,/no public candidate submission API/i);
 assert.match(source,/manual review and submission required/i);
 const preparation=source.split("async function submitReviewedApplication")[0];
 assert.doesNotMatch(preparation,/requestSubmit\(/);
 assert.doesNotMatch(source,/\.submit\(/);
});
test("form readiness inspects resume upload and screening fields without changing them",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 assert.match(source,/input\[type='file'\]/);
 assert.match(source,/screeningQuestions/);
 assert.match(source,/fileFields/);
 assert.match(source,/will not choose answers or upload a file automatically/);
 assert.doesNotMatch(source,/\.files\s*=|\.click\(\).*file/i);
 const preparation=source.split("async function submitReviewedApplication")[0];
 assert.doesNotMatch(preparation,/requestSubmit\(/);
 assert.doesNotMatch(source,/\.submit\(/);
});
test("popup save-current-job message is handled and deduplicated by the background worker",()=>{\n const source=fs.readFileSync(path.join(root,"extension/background.js"),"utf8");\n assert.ok(source.includes("APPLYZEM_SAVE_JOB"));\n assert.ok(source.includes("const applyUrl=validUrl(j.applyUrl)||url"));\n assert.ok(source.includes("status:\\"Saved for review\\""));\n assert.ok(source.includes("existing=q.find(x=>x.url===url)"));\n});\ntest("web queue bridge validates the exact origin and same-window messages",()=>{
 const bg=fs.readFileSync(path.join(root,"extension/background.js"),"utf8");
 const bridge=fs.readFileSync(path.join(root,"extension/web-bridge.js"),"utf8");
 assert.ok(bg.includes("APPLYZEM_WEB_SYNC"));
 assert.ok(bg.includes("https://applyze-m.vercel.app"));
 assert.ok(bg.includes('j.status="Opened for review"'));
 assert.ok(bridge.includes("e.origin!==ORIGIN"));
 assert.ok(bridge.includes("e.source!==window"));
});
test("web app loads the bridge client and only syncs individually cleared jobs",()=>{
 const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
 const client=fs.readFileSync(path.join(root,"extension/bridge-client.js"),"utf8");
 assert.ok(html.includes('/extension/bridge-client.js'));
 assert.ok(html.includes("syncApplyQueueToExtension"));
 assert.ok(html.includes("userPermissionGranted"));
 assert.ok(client.includes("APPLYZEM_EXTENSION_SYNC"));
});
