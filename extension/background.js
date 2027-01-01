"use strict";
const KEY="applyzemExtensionQueue";
chrome.runtime.onInstalled.addListener(async()=>{const data=await chrome.storage.local.get(KEY);if(!Array.isArray(data[KEY]))await chrome.storage.local.set({[KEY]:[]});});
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
 if(message?.type!=="APPLYZEM_SAVE_JOB")return;
 (async()=>{
  let url;try{url=new URL(String(message.job?.url||""));if(!["https:","http:"].includes(url.protocol)||url.username||url.password)throw Error();}catch{sendResponse({ok:false,error:"Invalid job URL."});return;}
  const data=await chrome.storage.local.get(KEY),queue=Array.isArray(data[KEY])?data[KEY]:[];
  const key=url.href.replace(/#.*$/,"").replace(/\/$/,"").toLowerCase();
  if(queue.some(item=>item.key===key)){sendResponse({ok:false,error:"This listing is already in your queue."});return;}
  const job={id:crypto.randomUUID(),key,url:url.href,title:String(message.job.title||"Untitled role").slice(0,180),company:String(message.job.company||"Company not identified").slice(0,180),location:String(message.job.location||"").slice(0,180),description:String(message.job.description||"").slice(0,5000),applyUrl:String(message.job.applyUrl||"").slice(0,2000),platform:String(message.job.platform||"direct"),savedAt:new Date().toISOString(),status:"Saved for review"};
  queue.unshift(job);await chrome.storage.local.set({[KEY]:queue.slice(0,500)});sendResponse({ok:true,job});
 })().catch(error=>sendResponse({ok:false,error:error.message||"Could not save listing."}));
 return true;
});