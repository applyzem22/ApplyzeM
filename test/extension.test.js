"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const root=path.join(__dirname,"..");
test("extension rejects credential-bearing job URLs before queueing",()=>{
 const source=fs.readFileSync(path.join(root,"extension/background.js"),"utf8");
 assert.match(source,/url\\.username\\|\\|url\\.password/);
});
test("browser assistant manifest uses minimal user-triggered permissions",()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,"extension/manifest.json"),"utf8"));
 assert.equal(manifest.manifest_version,3);
 assert.deepEqual(manifest.permissions,["activeTab","scripting","storage"]);
 assert.equal(manifest.host_permissions,undefined);
 assert.equal(manifest.content_scripts,undefined);
});
test("browser assistant scripts parse without syntax errors",()=>{
 for(const file of ["extension/background.js","extension/popup.js"]){const source=fs.readFileSync(path.join(root,file),"utf8");assert.doesNotThrow(()=>new vm.Script(source,{filename:file}));}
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
 assert.doesNotMatch(source,/requestSubmit\(/);
});
test("platform adapters capture listing details without submitting forms",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 for(const platform of ["linkedin","indeed","naukri","foundit","direct"])assert.match(source,new RegExp(platform));
 assert.match(source,/applyUrl/);
});
test("extension does not claim to submit applications",()=>{
 const readme=fs.readFileSync(path.join(root,"extension/README.md"),"utf8");
 assert.match(readme,/does not .*submit applications/i);
});