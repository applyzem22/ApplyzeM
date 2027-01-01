"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const root=path.join(__dirname,"..");
test("browser assistant manifest uses minimal user-triggered permissions",()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,"extension/manifest.json"),"utf8"));
 assert.equal(manifest.manifest_version,3);
 assert.deepEqual(manifest.permissions,["activeTab","scripting","storage"]);
 assert.equal(manifest.host_permissions,undefined);
 assert.equal(manifest.content_scripts,undefined);
});
test("browser assistant scripts parse without syntax errors",()=>{
 for(const file of ["extension/background.js","extension/popup.js"]){
  const source=fs.readFileSync(path.join(root,file),"utf8");
  assert.doesNotThrow(()=>new vm.Script(source,{filename:file}));
 }
});
test("popup has working save and export handlers",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 assert.match(source,/addEventListener\("click",saveCurrentJob\)/);
 assert.match(source,/addEventListener\("click",async\(\)=>/);
 assert.match(source,/APPLYZEM_SAVE_JOB/);
});
test("platform adapters capture details without submitting forms",()=>{
 const source=fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
 for(const platform of ["linkedin","indeed","naukri","foundit","direct"])assert.match(source,new RegExp(platform));
 assert.match(source,/applyUrl/);
 assert.doesNotMatch(source,/\.submit\(/);
});
test("extension does not claim to submit applications",()=>{
 const readme=fs.readFileSync(path.join(root,"extension/README.md"),"utf8");
 assert.match(readme,/not bulk auto-apply/i);
 assert.match(readme,/does not .*submit applications/i);
});