"use strict";
const $=id=>document.getElementById(id);
const KEY="applyzemExtensionQueue",PROFILE_KEY="applyzemVerifiedProfile";
function platform(host){host=String(host||"").replace(/^www\./,"").toLowerCase();if(host==="linkedin.com"||host.endsWith(".linkedin.com"))return"linkedin";if(host==="indeed.com"||host.endsWith(".indeed.com"))return"indeed";if(host==="naukri.com"||host.endsWith(".naukri.com"))return"naukri";if(["foundit.in","foundit.com"].some(x=>host===x||host.endsWith("."+x)))return"foundit";return"direct";}
async function render(){const data=await chrome.storage.local.get([KEY,PROFILE_KEY]),items=Array.isArray(data[KEY])?data[KEY]:[],p=data[PROFILE_KEY]||{};$("queue").innerHTML=items.length?items.slice(0,8).map(x=>'<div class="job"><b>'+escapeHtml(x.title)+'</b><span class="small">'+escapeHtml(x.company)+' · '+escapeHtml(x.platform)+' · '+escapeHtml(x.status)+'</span></div>').join(""):'<p>No saved jobs yet.</p>';for(const [field,id] of [["name","profileName"],["email","profileEmail"],["phone","profilePhone"],["location","profileLocation"]])$(id).value=p[field]||"";}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function getProfile(){return{name:$("profileName").value.trim(),email:$("profileEmail").value.trim(),phone:$("profilePhone").value.trim(),location:$("profileLocation").value.trim()};}
async function saveCurrentJob(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!tab?.id||!/^https?:/.test(tab.url||"")){$("status").textContent="Open a public job listing first.";return;}
 try{const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
  const host=location.hostname.replace(/^www\./,"").toLowerCase(),platform=host.endsWith("linkedin.com")?"linkedin":host.endsWith("indeed.com")?"indeed":host.endsWith("naukri.com")?"naukri":(host.endsWith("foundit.in")||host.endsWith("foundit.com"))?"foundit":"direct";
  const selectors={linkedin:{title:[".job-details-jobs-unified-top-card__job-title","h1"],company:[".job-details-jobs-unified-top-card__company-name","a.topcard__org-name-link"],location:[".job-details-jobs-unified-top-card__primary-description-container"],description:[".jobs-description__content","[id*='job-details']"],apply:["a.jobs-apply-button","a[href*='apply']"]},indeed:{title:["h1[data-testid='jobsearch-JobInfoHeader-title']","h1"],company:["[data-testid='inlineHeader-companyName']","[data-testid='company-name']"],location:["[data-testid='inlineHeader-companyLocation']"],description:["#jobDescriptionText"],apply:["a[data-testid*='apply']","a[href*='apply']"]},naukri:{title:[".styles_jd-header-title__rZwM1","h1"],company:[".styles_jd-header-comp-name__MvqAI","a[class*='comp-name']"],location:[".styles_jhc__location__W_pVs"],description:[".styles_JDC__dang-inner-html__h0K4t"],apply:["a[class*='apply']"]},foundit:{title:["h1"],company:["[class*='companyName']","[class*='company-name']"],location:["[class*='location']"],description:["[class*='jobDescription']","[class*='job-description']"],apply:["a[class*='apply']"]},direct:{title:["h1"],company:["[itemprop='hiringOrganization']","[class*='company-name']","[class*='companyName']"],location:["[itemprop='jobLocation']","[class*='location']"],description:["[itemprop='description']","main"],apply:["a[href*='apply']"]}};
  const first=arr=>{for(const sel of arr){const el=document.querySelector(sel),v=(el?.innerText||el?.textContent||"").trim();if(v)return v.slice(0,5000);}return"";},applyEl=(selectors[platform].apply||[]).map(s=>document.querySelector(s)).find(Boolean);
  return{title:first(selectors[platform].title)||document.title||"Untitled role",company:first(selectors[platform].company)||"Company not identified",location:first(selectors[platform].location),description:first(selectors[platform].description),applyUrl:applyEl?.href||"",url:location.href,platform};
 }});const job=results?.[0]?.result;if(!job)throw Error("Could not read this page.");const response=await chrome.runtime.sendMessage({type:"APPLYZEM_SAVE_JOB",job});$("status").textContent=response?.ok?"Saved locally. No application was submitted.":(response?.error||"Could not save listing.");await render();
 }catch(error){$("status").textContent=error.message||"Could not read this page.";}
}
async function prepareForm(){
 const profile=getProfile();if(!profile.name||!profile.email){$("fillStatus").textContent="Add at least your verified full name and email, then save the profile.";return;}
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)){$("fillStatus").textContent="Please check the email address.";return;}
 await chrome.storage.local.set({[PROFILE_KEY]:profile});
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.id||!/^https?:/.test(tab.url||"")){$("fillStatus").textContent="Open an employer application form first.";return;}
 try{
  const adapter=window.ApplyzeMAdapters.forHost(tab.url);
  const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:(data,adapter)=>{
   const normalize=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
   const fullName=String(data.name||"").trim(),nameParts=fullName.split(/\s+/).filter(Boolean);
   const values=[
    {key:"name",value:fullName,terms:["full name","your name","candidate name"],autocomplete:["name"]},
    {key:"first name",value:nameParts[0]||"",terms:["first name","given name"],autocomplete:["given-name"]},
    {key:"last name",value:nameParts.slice(1).join(" "),terms:["last name","family name","surname"],autocomplete:["family-name"]},
    {key:"email",value:data.email,terms:adapter.terms.email,autocomplete:["email"]},
    {key:"phone",value:data.phone,terms:adapter.terms.phone,autocomplete:["tel","tel-national"]},
    {key:"location",value:data.location,terms:adapter.terms.location,autocomplete:["address-level2"]}
   ];
   const labels=el=>{const parts=[];if(el.id){const l=document.querySelector('label[for="'+CSS.escape(el.id)+'"]');if(l)parts.push(l.innerText);}if(el.labels)for(const l of el.labels)parts.push(l.innerText);for(const a of ["aria-label","placeholder","name"])if(el.getAttribute(a))parts.push(el.getAttribute(a));return normalize(parts.join(" "));};
   const candidates=Array.from(document.querySelectorAll("input:not([type]),input[type='text'],input[type='email'],input[type='tel'],textarea")).filter(el=>!el.disabled&&!el.readOnly&&el.getClientRects().length&&el.type!=="password"&&!el.value.trim());
   const filled=[],skipped=[];for(const el of candidates){const label=labels(el),auto=normalize(el.autocomplete);let match=null;for(const item of values){if(!item.value)continue;const exactAuto=item.autocomplete.some(x=>auto===normalize(x));const exactLabel=item.terms.some(t=>{const term=normalize(t);return label===term||label.startsWith(term+" ")||label.endsWith(" "+term)||label.includes(" "+term+" ");});if(exactAuto||exactLabel){match=item;break;}}
    if(!match)continue;
    const setter=Object.getOwnPropertyDescriptor(el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value")?.set;if(!setter){skipped.push(label||"unlabelled field");continue;}setter.call(el,match.value);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));filled.push(match.key);
   }
   const visible=el=>el.getClientRects().length&&!el.disabled;
   const requiredControls=Array.from(document.querySelectorAll("input[required],select[required],textarea[required],[aria-required='true']")).filter(el=>visible(el)&&!el.disabled);
   const requiredRadioNames=new Set(requiredControls.filter(el=>el.type==="radio").map(el=>el.name||el.id));
   const requiredMissing=requiredControls.filter(el=>{
    if(el.type==="checkbox")return !el.checked;
    if(el.type==="radio"){
     const group=requiredControls.filter(item=>item.type==="radio"&&(item.name||item.id)===(el.name||el.id));
     if(group[0]!==el)return false;
     return !group.some(item=>item.checked);
    }
    return !String(el.value||"").trim();
   }).length;
   const pageText=(document.body?.innerText||"").slice(0,12000).toLowerCase();
   const blockers=[];
   if(document.querySelector("input[type='password']")||/sign in to apply|log in to apply|login required/.test(pageText))blockers.push("login or password field");
   if(document.querySelector("iframe[src*='captcha'],iframe[title*='captcha' i],[class*='captcha' i],[id*='captcha' i]")||/verify you are human|security check|captcha/.test(pageText))blockers.push("CAPTCHA or security check");
   if(/work authorization|visa sponsorship|legally authorized|sponsorship required/.test(pageText))blockers.push("work authorization question");
   if(/equal opportunity|disability|veteran status|race\/ethnicity|gender identity/.test(pageText))blockers.push("optional demographic questionnaire");
   const submitAvailable=!!document.querySelector("button[type='submit'],input[type='submit']");
   const fileFields=Array.from(document.querySelectorAll("input[type='file']")).filter(visible).map(el=>({label:labels(el)||"Unlabelled file upload",accept:el.accept||"Any file type",multiple:!!el.multiple}));
   const questionFields=Array.from(document.querySelectorAll("textarea,select,input[type='radio'],input[type='checkbox']")).filter(visible).map(el=>({label:labels(el)||el.getAttribute("aria-label")||el.name||"Unlabelled question",type:el.type||el.tagName.toLowerCase(),required:!!el.required||el.getAttribute("aria-required")==="true"}));
   const screeningQuestions=[...new Map(questionFields.map(item=>[item.label+"|"+item.type,item])).values()].slice(0,30);
   return{filled,unmatched:candidates.length-filled.length,host:location.hostname,requiredMissing,blockers,submitAvailable,formReadiness:{fileFields,screeningQuestions}};

  },args:[profile,adapter]});
  const report=results?.[0]?.result;if(!report)throw Error("Could not inspect this form.");const unique=[...new Set(report.filled)];const blockers=report.blockers||[];const required=report.requiredMissing||0;const submit=report.submitAvailable?"A submit control exists, but ApplyzeM will not activate it.":"No standard submit control was detected."; const readiness=report.formReadiness||{}; const uploads=(readiness.fileFields||[]).map(x=>x.label+" ["+x.accept+"]"); const questions=(readiness.screeningQuestions||[]).map(x=>(x.required?"Required: ":"")+x.label); const reviewText=" Resume upload fields detected: "+uploads.length+(uploads.length?" ("+uploads.join("; ")+")":"")+". Screening/choice fields detected: "+questions.length+(questions.length?". Review manually: "+questions.join("; "):".")+" ApplyzeM will not choose answers or upload a file automatically."; const capability=adapter.submissionMode==="user-confirmed-browser"?"This ATS has a public job-feed API, but no public candidate submission API. Use the separate Submit reviewed application action only after checking every field and confirming.":adapter.id==="workday"?"Workday has no public candidate submission API in this integration; manual review and submission required.":"No verified candidate submission integration is available for this portal; manual review and submission required."; $("fillStatus").textContent=adapter.name+" adapter: prepared "+unique.length+" field type(s): "+(unique.join(", ")||"none")+". "+report.unmatched+" other blank field(s) left untouched. "+required+" required field(s) still need review. "+(blockers.length?"Potential blockers: "+blockers.join(", ")+". ":"")+capability+" "+submit+reviewText+" Review every field; use Submit reviewed application only when ready.";
 }catch(error){$("fillStatus").textContent="Could not prepare this form: "+(error.message||"unknown error");}
}

async function submitReviewedApplication(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!tab?.id||!/^https?:/.test(tab.url||"")){$("fillStatus").textContent="Open the employer application form in the active tab first.";return;}
 const approved=confirm("Submit the application on the current employer website? Check the employer, job, every answer and attached resume first. This action may be irreversible.");
 if(!approved)return;
 try{
  const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
   const visible=el=>el.getClientRects().length&&!el.disabled;
   const candidateForms=Array.from(document.forms).filter(f=>visible(f)&&f.querySelector("button[type='submit'],input[type='submit'],button:not([type])"));
   if(!candidateForms.length)return{ok:false,reason:"No visible application form with a submit control was found."};
   if(candidateForms.length!==1)return{ok:false,reason:"Multiple visible forms were found. ApplyzeM will not guess which form is the application; open the dedicated employer application page and try again."};
   const form=candidateForms[0];
   const text=(document.body?.innerText||"").slice(0,16000).toLowerCase();
   if(document.querySelector("input[type='password']")||/sign in to apply|log in to apply|login required/.test(text))return{ok:false,reason:"Login is required. Sign in yourself and review again."};
   if(document.querySelector("iframe[src*='captcha'],iframe[title*='captcha' i],[class*='captcha' i],[id*='captcha' i]")||/verify you are human|security check|captcha/.test(text))return{ok:false,reason:"A CAPTCHA or security check is present. Complete it yourself; ApplyzeM will not bypass it."};
   const requiredControls=Array.from(form.querySelectorAll("input[required],select[required],textarea[required],[aria-required='true']")).filter(el=>visible(el)&&!el.disabled);
   const missing=requiredControls.filter(el=>{
    if(el.type==="file")return !el.files||el.files.length===0;
    if(el.type==="checkbox")return !el.checked;
    if(el.type==="radio"){
     const group=requiredControls.filter(item=>item.type==="radio"&&(item.name||item.id)===(el.name||el.id));
     if(group[0]!==el)return false;
     return !group.some(item=>item.checked);
    }
    return !String(el.value||"").trim();
   });
   if(missing.length)return{ok:false,reason:missing.length+" required field(s) are incomplete, including any required resume upload. Complete them manually."};
   const invalid=Array.from(form.querySelectorAll("input,select,textarea")).filter(el=>visible(el)&&!el.disabled&&typeof el.checkValidity==="function"&&!el.checkValidity());
   if(invalid.length)return{ok:false,reason:invalid.length+" field(s) failed the website's validation. Review them manually."};
   const submit=form.querySelector("button[type='submit'],input[type='submit'],button:not([type])");
   if(!submit||submit.disabled)return{ok:false,reason:"The employer submit control is unavailable or disabled."};
   form.requestSubmit(submit);
   return{ok:true,reason:"The employer form's native submit flow was triggered. Wait for the employer website's confirmation; this does not prove acceptance."};
  }});
  const result=results?.[0]?.result;
  $("fillStatus").textContent=result?.reason||"Could not verify the employer form result.";
 }catch(error){$("fillStatus").textContent="Submission was not confirmed: "+(error.message||"unknown error");}
}

$("save").addEventListener("click",saveCurrentJob);
$("submitReviewed").addEventListener("click",submitReviewedApplication);
$("saveProfile").addEventListener("click",async()=>{const p=getProfile();await chrome.storage.local.set({[PROFILE_KEY]:p});$("fillStatus").textContent="Verified profile saved locally. Check details before each use.";});
$("prepareForm").addEventListener("click",prepareForm);
$("exportQueue").addEventListener("click",async()=>{const data=await chrome.storage.local.get(KEY),items=Array.isArray(data[KEY])?data[KEY]:[];const blob=new Blob([JSON.stringify({app:"ApplyzeM",schemaVersion:1,exportedAt:new Date().toISOString(),jobs:items},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="ApplyzeM_Extension_Queue.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$("status").textContent=items.length+" saved listing(s) exported. Import the JSON in ApplyzeM.";});
$("openQueue").addEventListener("click",()=>chrome.tabs.create({url:"https://applyze-m.vercel.app/"}));
render();