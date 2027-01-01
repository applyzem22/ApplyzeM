"use strict";

/** ApplyzeM application planning and fraud-risk screening. No form is submitted here. */
const PLATFORM_HOSTS=Object.freeze({linkedin:["linkedin.com"],indeed:["indeed.com"],naukri:["naukri.com"],foundit:["foundit.in","foundit.com"],greenhouse:["boards.greenhouse.io","job-boards.greenhouse.io"],lever:["jobs.lever.co","jobs.eu.lever.co"],ashby:["jobs.ashbyhq.com"],workday:["myworkdayjobs.com"],direct:[]});
const ATS_CAPABILITIES=Object.freeze({
 greenhouse:{jobFeed:"public-documented",candidateSubmissionApi:false,submissionMode:"user-confirmed-browser"},
 lever:{jobFeed:"public-documented",candidateSubmissionApi:false,submissionMode:"user-confirmed-browser"},
 ashby:{jobFeed:"public-documented",candidateSubmissionApi:false,submissionMode:"user-confirmed-browser"},
 workday:{jobFeed:"site-endpoint-not-public-api",candidateSubmissionApi:false,submissionMode:"manual-review"}
});
const REQUIRED_PROFILE_FIELDS=Object.freeze(["fullName","email"]);
function normaliseHost(value){try{return new URL(value).hostname.toLowerCase().replace(/^www\./,"");}catch{return"";}}
function detectPlatform(value){const host=normaliseHost(value);if(!host)return"unknown";for(const [platform,domains] of Object.entries(PLATFORM_HOSTS)){if(platform!=="direct"&&domains.some(domain=>host===domain||host.endsWith("."+domain)))return platform;}return"direct";}
function getPlatformCapabilities(platform){return ATS_CAPABILITIES[platform]||{jobFeed:"platform-or-site-specific",candidateSubmissionApi:false,submissionMode:"manual-review"};}
function validateCandidate(profile={}){const missing=REQUIRED_PROFILE_FIELDS.filter(key=>!String(profile[key]||"").trim()),invalid=[],email=String(profile.email||"").trim(),phone=String(profile.phone||"").trim();if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))invalid.push("email");if(phone&&!/^[+()\d .-]{7,30}$/.test(phone))invalid.push("phone");return{valid:missing.length===0&&invalid.length===0,missing,invalid};}

/**
 * Transparent heuristic signals only; this is not proof of fraud or a trained AI verdict.
 * A risk flag always pauses the job for explicit, per-job user consent.
 */
function evaluateJobRisk(job={}) {
 const reasons=[],text=[job.title,job.company,job.description,job.location,job.applyUrl,job.url,job.contactEmail].map(x=>String(x||"")).join(" ").toLowerCase();
 let score=0;
 const add=(points,reason)=>{score+=points;reasons.push(reason);};
 const feeSignalText=text.replace(/\b(no|without|never)\s+(?:any\s+)?(?:registration fee|application fee|processing fee|security deposit|pay to apply|training fee|refundable deposit)\b/g,"");
 if(/\b(registration fee|application fee|processing fee|security deposit|pay to apply|training fee|refundable deposit)\b/.test(feeSignalText))add(4,"The listing appears to request money or a fee.");
 if(/\b(guaranteed job|100% placement|instant offer|no interview required)\b/.test(text))add(2,"It makes unusually strong hiring or placement promises.");
 if(/\b(whatsapp only|telegram only|contact only on whatsapp)\b/.test(text))add(2,"Recruitment appears to rely only on a messaging channel.");
 const email=String(job.contactEmail||"").toLowerCase();
 if(/@(gmail|yahoo|outlook|hotmail)\./.test(email))add(2,"The contact email uses a general email provider rather than a company domain.");
 if(!String(job.company||"").trim()||/company not identified|confidential employer/i.test(String(job.company||"")))add(2,"The employer identity is missing or unclear.");
 let host="";try{host=new URL(job.url).hostname.toLowerCase().replace(/^www\./,"");}catch{}
 if(host&&/(bit\.ly|tinyurl\.com|t\.co)$/.test(host))add(2,"The job link uses a URL-shortening service.");
 const level=score>=4?"high":score>=2?"caution":"low";
 return{score,level,reasons,permissionRequired:score>=2,disclaimer:"Automated screening can make mistakes. A warning is not proof that a job is fraudulent; verify the employer independently."};
}
function resolveRiskPermission(item,explicitPermission){if(!item||typeof item!=="object")return{allowed:false,status:"invalid-item"};if(item.risk?.permissionRequired&&explicitPermission!==true)return{...item,userPermissionGranted:false,status:"risk-review-required",submissionEnabled:false};return{...item,userPermissionGranted:item.risk?.permissionRequired?true:false,status:item.status==="profile-incomplete"?"profile-incomplete":"needs-platform-adapter",submissionEnabled:false};}
function buildApplicationPlan(jobs,profile,options={}){const threshold=Number(options.threshold??75),validation=validateCandidate(profile),seen=new Set(),items=[];for(const job of Array.isArray(jobs)?jobs:[]){let url;try{url=new URL(job.url);if(!["http:","https:"].includes(url.protocol)||url.username||url.password)continue;}catch{continue;}const key=url.href.replace(/#.*$/,"").replace(/\/$/,"").toLowerCase();if(seen.has(key))continue;seen.add(key);const match=Number(job.matchScore);if(!Number.isFinite(match)||match<threshold)continue;const risk=evaluateJobRisk(job),riskHeld=risk.permissionRequired;items.push({jobId:String(job.id||key),url:url.href,platform:detectPlatform(url.href),matchScore:match,risk,userPermissionGranted:false,status:validation.valid?(riskHeld?"risk-review-required":"needs-platform-adapter"):"profile-incomplete",missingProfileFields:validation.missing,invalidProfileFields:validation.invalid,submissionEnabled:false});}items.sort((a,b)=>b.matchScore-a.matchScore);return{threshold,eligibleCount:items.length,riskReviewCount:items.filter(x=>x.risk.permissionRequired).length,profileValid:validation.valid,items,note:"Suspicious listings are paused until the user explicitly approves each job. Approval does not submit an application; a tested authenticated platform adapter is still required."};}
module.exports={detectPlatform,getPlatformCapabilities,validateCandidate,evaluateJobRisk,resolveRiskPermission,buildApplicationPlan};
