"use strict";
const KEY="applyzemExtensionQueue";
let saveQueue=Promise.resolve();
function canonicalJobUrl(value){
 const url=new URL(value);
 url.hash="";
 for(const key of [...url.searchParams.keys()]){
  const lower=key.toLowerCase();
  if(lower.startsWith("utm_")||["fbclid","gclid","dclid","msclkid","ref","referrer","source","sourceid","trackingid"].includes(lower))url.searchParams.delete(key);
 }
 url.searchParams.sort();
 url.pathname=url.pathname.replace(/\/+$/,"")||"/";
 url.hostname=url.hostname.toLowerCase().replace(/^www\./,"");
 return url.href;
}
function safeHttpUrl(value){
 if(!String(value||"").trim())return "";
 let url;
 try{url=new URL(String(value));}catch{return null;}
 if(!["https:","http:"].includes(url.protocol)||url.username||url.password)return null;
 return url.href;
}
chrome.runtime.onInstalled.addListener(async()=>{const data=await chrome.storage.local.get(KEY);if(!Array.isArray(data[KEY]))await chrome.storage.local.set({[KEY]:[]});});
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
 if(message?.type!=="APPLYZEM_SAVE_JOB")return;
 const operation=saveQueue.then(async()=>{
  const safeJob=safeHttpUrl(message.job?.url);
  if(!safeJob)return{ok:false,error:"Invalid job URL."};
  const safeApply=message.job?.applyUrl?safeHttpUrl(message.job.applyUrl):"";
  if(safeApply===null)return{ok:false,error:"Invalid application URL. Only standard HTTP or HTTPS links are allowed."};
  const url=new URL(safeJob),key=canonicalJobUrl(safeJob);
  const data=await chrome.storage.local.get(KEY),queue=Array.isArray(data[KEY])?data[KEY]:[];
  if(queue.some(item=>item.key===key))return{ok:false,error:"This listing is already in your queue."};
  const job={id:crypto.randomUUID(),key,url:url.href,title:String(message.job.title||"Untitled role").slice(0,180),company:String(message.job.company||"Company not identified").slice(0,180),location:String(message.job.location||"").slice(0,180),description:String(message.job.description||"").slice(0,5000),applyUrl:safeApply,platform:String(message.job.platform||"direct").slice(0,40),savedAt:new Date().toISOString(),status:"Saved for review"};
  queue.unshift(job);await chrome.storage.local.set({[KEY]:queue.slice(0,500)});
  return{ok:true,job};
 });
 saveQueue=operation.catch(()=>{});
 operation.then(sendResponse).catch(error=>sendResponse({ok:false,error:error.message||"Could not save listing."}));
 return true;
});
