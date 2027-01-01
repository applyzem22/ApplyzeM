"use strict";
const $=id=>document.getElementById(id);
const KEY="applyzemExtensionQueue";
function platform(host){host=String(host||"").replace(/^www\\./,"").toLowerCase();if(host==="linkedin.com"||host.endsWith(".linkedin.com"))return"linkedin";if(host==="indeed.com"||host.endsWith(".indeed.com"))return"indeed";if(host==="naukri.com"||host.endsWith(".naukri.com"))return"naukri";if(["foundit.in","foundit.com"].some(x=>host===x||host.endsWith("."+x)))return"foundit";return"direct";}
async function render(){const data=await chrome.storage.local.get(KEY),items=Array.isArray(data[KEY])?data[KEY]:[];$("queue").innerHTML=items.length?items.slice(0,8).map(x=>'<div class="job"><b>'+escapeHtml(x.title)+'</b><span class="small">'+escapeHtml(x.company)+' · '+escapeHtml(x.platform)+' · '+escapeHtml(x.status)+'</span></div>').join(""):'<p>No saved jobs yet.</p>';}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function saveCurrentJob(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!tab?.id||!/^https?:/.test(tab.url||"")){$("status").textContent="Open a public job listing first.";return;}
 try{
  const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
   const host=location.hostname.replace(/^www\\./,"").toLowerCase();
   const platform=host.endsWith("linkedin.com")?"linkedin":host.endsWith("indeed.com")?"indeed":host.endsWith("naukri.com")?"naukri":(host.endsWith("foundit.in")||host.endsWith("foundit.com"))?"foundit":"direct";
   const selectors={
    linkedin:{title:[".job-details-jobs-unified-top-card__job-title","h1"],company:[".job-details-jobs-unified-top-card__company-name","a.topcard__org-name-link"],location:[".job-details-jobs-unified-top-card__primary-description-container"],description:[".jobs-description__content","[id*='job-details']"],apply:["a.jobs-apply-button","button.jobs-apply-button","a[href*='apply']"]},
    indeed:{title:["h1[data-testid='jobsearch-JobInfoHeader-title']","h1"],company:["[data-testid='inlineHeader-companyName']","[data-testid='company-name']"],location:["[data-testid='inlineHeader-companyLocation']"],description:["#jobDescriptionText"],apply:["a[data-testid*='apply']","button[data-testid*='apply']","a[href*='apply']"]},
    naukri:{title:[".styles_jd-header-title__rZwM1","h1"],company:[".styles_jd-header-comp-name__MvqAI","a[ class*='comp-name']"],location:[".styles_jhc__location__W_pVs"],description:[".styles_JDC__dang-inner-html__h0K4t"],apply:["button[class*='apply']","a[class*='apply']"]},
    foundit:{title:["h1"],company:["[class*='companyName']","[class*='company-name']"],location:["[class*='location']"],description:["[class*='jobDescription']","[class*='job-description']"],apply:["a[class*='apply']","button[class*='apply']"]},
    direct:{title:["h1"],company:["[itemprop='hiringOrganization']","[class*='company-name']","[class*='companyName']"],location:["[itemprop='jobLocation']","[class*='location']"],description:["[itemprop='description']","main"],apply:["a[href*='apply']","button[type='submit']"]}
   };
   const first=arr=>{for(const sel of arr){const el=document.querySelector(sel);const value=(el?.innerText||el?.textContent||"").trim();if(value)return value.slice(0,5000);}return"";};
   const applyEl=(selectors[platform].apply||[]).map(s=>document.querySelector(s)).find(Boolean);
   const applyHref=applyEl?.href||"";
   return {title:first(selectors[platform].title)||document.title||"Untitled role",company:first(selectors[platform].company)||"Company not identified",location:first(selectors[platform].location),description:first(selectors[platform].description),applyUrl:applyHref.startsWith("http")?applyHref:"",url:location.href,platform};
  }});
  const job=results?.[0]?.result;if(!job)throw Error("Could not read this page.");
  const response=await chrome.runtime.sendMessage({type:"APPLYZEM_SAVE_JOB",job});
  $("status").textContent=response?.ok?"Saved locally. No application was submitted.":(response?.error||"Could not save listing.");
  await render();
 }catch(error){$("status").textContent=error.message||"Could not read this page.";}
}
$("save").addEventListener("click",saveCurrentJob);
$("exportQueue").addEventListener("click",async()=>{
 const data=await chrome.storage.local.get(KEY),items=Array.isArray(data[KEY])?data[KEY]:[];
 const blob=new Blob([JSON.stringify({app:"ApplyzeM",schemaVersion:1,exportedAt:new Date().toISOString(),jobs:items},null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="ApplyzeM_Extension_Queue.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 $("status").textContent=items.length+" saved listing(s) exported. Import the JSON in ApplyzeM.";
});
$("openQueue").addEventListener("click",()=>chrome.tabs.create({url:"https://applyze-m.vercel.app/"}));
render();