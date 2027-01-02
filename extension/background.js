"use strict";
const KEY="applyzemExtensionQueue", PROFILE_KEY="applyzemVerifiedProfile";
chrome.runtime.onInstalled.addListener(async()=>{const data=await chrome.storage.local.get([KEY,PROFILE_KEY]);if(!Array.isArray(data[KEY]))await chrome.storage.local.set({[KEY]:[]});});
function validUrl(value){try{const u=new URL(String(value||""));return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
 if(message?.type==="APPLYZEM_WEB_SYNC"){
  (async()=>{const origin=sender.origin||sender.url||"";if(!origin.startsWith("https://applyze-m.vercel.app"))throw Error("Untrusted sender.");
   const profile=message.profile&&typeof message.profile==="object"?message.profile:{};
   const jobs=Array.isArray(message.jobs)?message.jobs.slice(0,200):[];
   const clean=jobs.map(j=>({id:String(j.id||crypto.randomUUID()),url:validUrl(j.url),title:String(j.title||"Untitled role").slice(0,180),company:String(j.company||"Company not identified").slice(0,180),location:String(j.location||"").slice(0,180),description:String(j.description||"").slice(0,5000),applyUrl:validUrl(j.applyUrl)||"",platform:"web-queue",status:"Queued",savedAt:new Date().toISOString()})).filter(j=>j.url);
   const data=await chrome.storage.local.get([KEY]);const prior=Array.isArray(data[KEY])?data[KEY]:[];const map=new Map(prior.map(j=>[j.url.replace(/#.*$/,"").replace(/\/$/,"").toLowerCase(),j]));for(const j of clean){const k=j.url.replace(/#.*$/,"").replace(/\/$/,"").toLowerCase();if(!map.has(k))map.set(k,j);}
   await chrome.storage.local.set({[KEY]:[...map.values()].slice(0,500),[PROFILE_KEY]:{name:String(profile.name||"").slice(0,120),email:String(profile.email||"").slice(0,180),phone:String(profile.phone||"").slice(0,40),location:String(profile.location||"").slice(0,120),resumeUrl:validUrl(profile.resumeUrl)||""}});
   sendResponse({ok:true,received:clean.length,queued:map.size});
  })().catch(e=>sendResponse({ok:false,error:e.message}));return true;
 }
 if(message?.type==="APPLYZEM_OPEN_NEXT"){
  (async()=>{const data=await chrome.storage.local.get(KEY),items=Array.isArray(data[KEY])?data[KEY]:[],next=items.find(j=>j.status==="Queued");if(!next){sendResponse({ok:false,error:"No queued jobs remain."});return;}const tab=await chrome.tabs.create({url:next.url,active:true});next.status="Opened for review";next.tabId=tab.id;await chrome.storage.local.set({[KEY]:items});sendResponse({ok:true,job:next});})().catch(e=>sendResponse({ok:false,error:e.message}));return true;
 }
 if(message?.type==="APPLYZEM_SAVE_JOB"){
  (async()=>{const url=validUrl(message.job?.url);if(!url)throw Error("Invalid job URL.");const data=await chrome.storage.local.get(KEY),queue=Array.isArray(data[KEY])?data[KEY]:[],key=url.replace(/#.*$/,"").replace(/\/$/,"").toLowerCase();if(queue.some(x=>x.key===key))throw Error("This listing is already in your queue.");const job={id:crypto.randomUUID(),key,url,title:String(message.job.title||"Untitled role").slice(0,180),company:String(message.job.company||"Company not identified").slice(0,180),location:String(message.job.location||"").slice(0,180),description:String(message.job.description||"").slice(0,5000),applyUrl:validUrl(message.job.applyUrl)||"",platform:String(message.job.platform||"direct"),savedAt:new Date().toISOString(),status:"Saved for review"};queue.unshift(job);await chrome.storage.local.set({[KEY]:queue.slice(0,500)});sendResponse({ok:true,job});})().catch(e=>sendResponse({ok:false,error:e.message}));return true;
 }
});
