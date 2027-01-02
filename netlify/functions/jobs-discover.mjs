const CACHE_TTL = 10 * 60 * 1000;
let cache = { at: 0, jobs: [], sources: [] };
const clean = (v, max = 500) => String(v || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
function safeUrl(value) { try { const u = new URL(value); return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password ? u.href : ""; } catch { return ""; } }
function canonicalJobUrl(value) {
  const safe = safeUrl(value);
  if (!safe) return "";
  try {
    const url = new URL(safe);
    url.hash = "";
    url.hostname = url.hostname.toLowerCase();
    if (url.hostname.startsWith("www.")) url.hostname = url.hostname.slice(4);
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid|ref|source)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    while (url.pathname.length > 1 && url.pathname.endsWith("/")) url.pathname = url.pathname.slice(0, -1);
    return url.toString();
  } catch { return ""; }
}
function normalizeRemote(item) {
  const url = safeUrl(item.url); if (!url || !item.position || !item.company) return null;
  return { id: "remoteok-" + String(item.id || url), title: clean(item.position, 140), company: clean(item.company, 100), location: clean(item.location || "Remote", 100), mode: "Remote", tags: Array.isArray(item.tags) ? item.tags.map(x => clean(x, 40)).filter(Boolean) : [], description: clean(item.description || "", 1400), url, source: "Remote OK", postedAt: item.date || null };
}
function normalizeArbeitnow(item) {
  const url = safeUrl(item.url); if (!url || !item.title || !item.company_name) return null;
  return { id: "arbeitnow-" + String(item.slug || url), title: clean(item.title, 140), company: clean(item.company_name, 100), location: clean(item.location || "Not specified", 100), mode: item.remote ? "Remote" : normalizeWorkMode(item.job_type || item.workplace_type || item.location_type), tags: Array.isArray(item.tags) ? item.tags.map(x => clean(x, 40)).filter(Boolean) : [], description: clean(item.description || "", 1400), url, source: "Arbeitnow", postedAt: item.created_at ? new Date(item.created_at * 1000).toISOString() : null };
}
function normalizeHimalayas(item) {
  const url = safeUrl(item.applicationLink); if (!url || !item.title || !item.companyName) return null;
  const restrictions = Array.isArray(item.locationRestrictions) ? item.locationRestrictions : [];
  const location = restrictions.length ? restrictions.join(", ") : "Worldwide";
  const tags = [...(Array.isArray(item.categories) ? item.categories : []), ...(Array.isArray(item.parentCategories) ? item.parentCategories : []), ...(Array.isArray(item.seniority) ? item.seniority : [])].map(x => clean(x, 50)).filter(Boolean);
  return { id: "himalayas-" + String(item.guid || url), title: clean(item.title, 140), company: clean(item.companyName, 100), location: clean(location, 120), mode: "Remote", tags, description: clean(item.description || item.excerpt || "", 1400), url, source: "Himalayas (himalayas.app)", postedAt: item.pubDate ? new Date(item.pubDate * 1000).toISOString() : null };
}
function normalizeWorkMode(value, fallback = "Unspecified / check listing") {
  const mode = normalizePhrase(value || "");
  if (/\b(remote|work from home|wfh|fully remote)\b/.test(mode)) return "Remote";
  if (/\b(hybrid|partly remote|partially remote)\b/.test(mode)) return "Hybrid";
  if (/\b(on ?site|office based|in person|onsite)\b/.test(mode)) return "On-site";
  return fallback;
}
function parsePostedAt(value) {
  if (value === null || value === undefined || value === "") return null;
  const numeric = typeof value === "number" ? value : (/^\d{10,13}$/.test(String(value).trim()) ? Number(value) : NaN);
  const date = Number.isFinite(numeric)
    ? new Date(numeric < 1e12 ? numeric * 1000 : numeric)
    : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function isStaleJob(job, now = Date.now(), maxAgeDays = 90) {
  const posted = parsePostedAt(job.postedAt);
  if (!posted) return false; // Unknown dates are retained but never presented as verified fresh.
  const age = now - new Date(posted).getTime();
  return age > maxAgeDays * 24 * 60 * 60 * 1000 || age < -24 * 60 * 60 * 1000;
}
function normalizeJobicy(item) {
  const url = safeUrl(item.url); if (!url || !item.jobTitle || !item.companyName) return null;
  const tags = [...(Array.isArray(item.jobIndustry) ? item.jobIndustry : [item.jobIndustry]), ...(Array.isArray(item.jobType) ? item.jobType : [item.jobType]), ...(Array.isArray(item.jobLevel) ? item.jobLevel : [item.jobLevel])].map(x => clean(x, 50)).filter(Boolean);
  return { id: "jobicy-" + String(item.id || url), title: clean(item.jobTitle, 140), company: clean(item.companyName, 100), location: clean(item.jobGeo || "Remote / location not specified", 120), mode: normalizeWorkMode(item.workplaceType || item.workplace_type || item.workMode || item.jobWorkplaceType || (/\bremote\b/i.test(String(item.jobGeo || "")) ? "Remote" : ""), "Unspecified / check listing"), tags, description: clean(item.jobDescription || item.jobExcerpt || "", 1400), url, source: "Jobicy", postedAt: item.pubDate || null };
}
async function getJobs() {
  if (cache.at && Date.now() - cache.at < CACHE_TTL) return cache;
  const sources = [
    ["Remote OK", "https://remoteok.com/api", d => Array.isArray(d) ? d.slice(1).map(normalizeRemote).filter(Boolean) : []],
    ["Arbeitnow", "https://www.arbeitnow.com/api/job-board-api", d => Array.isArray(d.data) ? d.data.map(normalizeArbeitnow).filter(Boolean) : []],
    ["Himalayas", "https://himalayas.app/jobs/api/search?sort=recent&page=1", d => Array.isArray(d.jobs) ? d.jobs.map(normalizeHimalayas).filter(Boolean) : []],
    ...[2, 3].map(page => ["Himalayas page " + page, "https://himalayas.app/jobs/api/search?sort=recent&page=" + page, d => Array.isArray(d.jobs) ? d.jobs.map(normalizeHimalayas).filter(Boolean) : []]),
    ["Jobicy relevant remote roles", "https://jobicy.com/api/jobs?count=100&geo=anywhere&tag=data%20entry,excel,inventory,reporting,operations,back%20office,stock%20control", d => Array.isArray(d.jobs) ? d.jobs.map(normalizeJobicy).filter(Boolean) : []],
    ...["data-entry", "excel", "operations", "inventory", "administration"].map(tag => ["Jobicy " + tag, "https://jobicy.com/api/jobs?count=50&geo=anywhere&tag=" + encodeURIComponent(tag), d => Array.isArray(d.jobs) ? d.jobs.map(normalizeJobicy).filter(Boolean) : []])
  ];
  const results = await Promise.allSettled(sources.map(async ([name, url, map]) => {
    const r = await fetch(url, { headers: { "User-Agent": "ApplyzeM/1.0 job discovery" }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(name + " unavailable");
    return { name, jobs: map(await r.json()) };
  }));
  const successful = results.filter(result => result.status === "fulfilled").map(result => result.value);
  const unique = new Map();
  for (const source of successful) for (const job of source.jobs) {
    const key = canonicalJobUrl(job.url);
    if (!key) continue;
    const existing = unique.get(key);
    if (!existing || (job.description.length + job.tags.length * 40) > (existing.description.length + existing.tags.length * 40)) unique.set(key, job);
  }
  const jobs = [...unique.values()].filter(job => !isStaleJob(job));
  if (successful.length) cache = { at: Date.now(), jobs, sources: successful.map(source => source.name) };
  return { jobs, sources: successful.map(source => source.name) };
}
function normalizePhrase(value) {
  return clean(value, 1200).toLowerCase().replace(/[^a-z0-9+.#]+/g, " ").trim().replace(/\s+/g, " ");
}
const SKILL_ALIASES = {
  "ms excel": "excel", "microsoft excel": "excel", "spreadsheets": "excel",
  "advanced excel": "excel", "vlookup": "excel", "hlookup": "excel", "xlookup": "excel",
  "powerbi": "power bi", "power bi desktop": "power bi",
  "google spreadsheets": "google sheets", "ms word": "microsoft word",
  "stock management": "inventory management", "stock control": "inventory management",
  "mis": "mis reporting", "data validation": "data quality",
  "data entry operator": "data entry", "typing": "data entry",
  "sql queries": "sql", "structured query language": "sql"
};
const ROLE_FAMILIES = [
  { key: "data entry", terms: ["data entry", "data processing", "data operations", "back office", "back-office", "records clerk", "computer operator", "office assistant", "administrative assistant"] },
  { key: "mis reporting", terms: ["mis", "mis executive", "mis reporting", "reporting analyst", "reporting executive", "operations analyst", "data analyst"] },
  { key: "inventory", terms: ["inventory", "stock manager", "stock management", "inventory control", "warehouse data", "store assistant"] },
  { key: "excel operations", terms: ["excel", "spreadsheet", "data coordinator", "operations coordinator", "operations assistant"] }
];
function canonicalPhrase(value) {
  const phrase = normalizePhrase(value);
  return SKILL_ALIASES[phrase] || phrase;
}
function phraseMatches(text, phrase) {
  const variants = [phrase];
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (canonical === phrase) variants.push(alias);
  }
  return variants.some(candidate => candidate && (" " + text + " ").includes(" " + candidate + " "));
}
function matchingRoleFamilies(role) {
  // Saved profiles can contain more than one target role (for example,
  // "Data Entry Operator / Stock Manager"). Match each role independently
  // so one phrase does not dilute the family detection for the others.
  const phrases = String(role || "").split(/[\/|,&;+]+|\band\b/i)
    .map(value => normalizePhrase(value)).filter(Boolean);
  if (!phrases.length) return [];
  const matches = ROLE_FAMILIES.filter(group => group.terms.some(term => phrases.some(phrase => {
    const candidate = normalizePhrase(term);
    const words = phrase.split(" ").filter(word => word.length > 2);
    return phrase.includes(candidate) || candidate.includes(phrase) ||
      (words.length > 1 && words.filter(word => candidate.includes(word)).length >= Math.ceil(words.length * 0.6));
  })));
  return matches;
}
function roleTerms(role) {
  const phrase = normalizePhrase(role);
  const families = matchingRoleFamilies(role);
  return families.length ? [...new Set(families.flatMap(group => group.terms))] : [phrase];
}
function isLocationEligible(job, requestedLocation) {
  if (!requestedLocation) return true;
  const actual = normalizePhrase(job.location || "");
  const wanted = normalizePhrase(requestedLocation);
  if ((" " + actual + " ").includes(" " + wanted + " ")) return true;
  if (["worldwide", "anywhere", "global", "all countries"].some(term => actual.includes(term))) return true;
  const indiaCities = ["jaipur", "delhi", "new delhi", "mumbai", "pune", "bengaluru", "bangalore", "hyderabad", "chennai", "kolkata", "ahmedabad", "gurugram", "gurgaon", "noida", "lucknow", "chandigarh", "indore", "anupgarh"];
  if (indiaCities.includes(wanted) && /\bindia\b/.test(actual)) return true;
  const ukCities = ["london", "manchester", "birmingham", "leeds", "glasgow", "edinburgh", "bristol", "liverpool", "cambridge", "oxford"];
  if (ukCities.includes(wanted) && /\b(united kingdom|uk|great britain|england|scotland|wales)\b/.test(actual)) return true;
  return false;
}
function scoreJob(job, role, skills, location) {
  const title = normalizePhrase(job.title);
  const body = normalizePhrase([job.description, ...(job.tags || [])].join(" "));
  const allText = normalizePhrase([title, body].join(" "));
  const rolePhrase = normalizePhrase(role);
  const inferredRoles = !rolePhrase ? ROLE_FAMILIES.filter(group => {
    const skillText = (skills || []).map(canonicalPhrase).join(" ");
    return (group.key === "data entry" && /data entry|data operations/.test(skillText)) ||
      (group.key === "mis reporting" && /mis reporting|excel|power bi|google sheets/.test(skillText)) ||
      (group.key === "inventory" && /inventory management/.test(skillText)) ||
      (group.key === "excel operations" && /excel|google sheets/.test(skillText));
  }) : [];
  const alternatives = rolePhrase ? roleTerms(role) : inferredRoles.flatMap(group => group.terms);
  const titleRoleMatch = alternatives.some(term => (" " + title + " ").includes(" " + normalizePhrase(term) + " "));
  const bodyRoleMatch = alternatives.some(term => (" " + body + " ").includes(" " + normalizePhrase(term) + " "));
  const directTitleMatch = !!rolePhrase && title.includes(rolePhrase);
  const roleWords = rolePhrase.split(" ").filter(word => word.length > 2 && !["and", "the", "for", "with"].includes(word));
  const tokenOverlap = roleWords.length ? roleWords.filter(word => title.includes(word)).length / roleWords.length : 0;
  const roleScore = rolePhrase ? (directTitleMatch ? 1 : titleRoleMatch ? 0.9 : bodyRoleMatch ? 0.72 : tokenOverlap * 0.65) : (titleRoleMatch ? 0.88 : bodyRoleMatch ? 0.65 : 0.35);
  const requestedFamilies = rolePhrase ? matchingRoleFamilies(role) : [];
  const jobFamily = ROLE_FAMILIES.find(group => group.terms.some(term => (" " + title + " ").includes(" " + normalizePhrase(term) + " ")));
  const compatibleFamilies = {
    "data entry": new Set(["data entry", "inventory", "excel operations"]),
    "mis reporting": new Set(["mis reporting", "data entry", "excel operations"]),
    inventory: new Set(["inventory", "data entry", "excel operations"]),
    "excel operations": new Set(["excel operations", "data entry", "mis reporting", "inventory"])
  };
  const familyCompatible = !requestedFamilies.length || !jobFamily ||
    requestedFamilies.some(group => compatibleFamilies[group.key]?.has(jobFamily.key));
  const knownFamilyMismatch = !!(requestedFamilies.length && jobFamily && !familyCompatible);
  const knownFamilyMissingFromTitle = !!(requestedFamilies.length && !jobFamily && !titleRoleMatch && !bodyRoleMatch);
  const skillPhrases = [...new Set((skills || []).map(canonicalPhrase).filter(Boolean))];
  const skillCatalog = [...new Set([
    ...Object.values(SKILL_ALIASES), "excel", "sql", "power bi", "google sheets",
    "data entry", "data quality", "mis reporting", "inventory management",
    "microsoft word", "communication", "customer service", "typing",
    "data analysis", "reporting", "administration", "project management",
    "accounting", "bookkeeping", "crm", "salesforce", "python", "javascript",
    "tableau", "access", "pivot tables", "vba", "email management",
    "documentation", "warehouse management", "stock control"
  ])];
  // Count tagged skills and explicit requirement sentences only. Generic mentions
  // in project summaries or company descriptions are not proof that an applicant
  // needs the skill for this role.
  const requirementSentences = (job.description || "").split(/[.!?]+/)
    .filter(sentence => /\b(required|requirements|must have|must be|proficien|experience with|knowledge of|familiar with|skills include|you will need|qualification|ability to use|working knowledge)\b/i.test(sentence));
  const evidenceText = normalizePhrase([job.title, ...(job.tags || []), ...requirementSentences].join(" "));
  const jobRequiredSkills = skillCatalog.filter(skill => phraseMatches(evidenceText, skill));
  const matchedSkills = skillPhrases.filter(skill => jobRequiredSkills.includes(skill));
  const family = ROLE_FAMILIES.find(group => group.terms.some(term => {
    const phrase = normalizePhrase(term);
    return (" " + title + " ").includes(" " + phrase + " ");
  })) || ROLE_FAMILIES.find(group => group.terms.some(term => {
    const phrase = normalizePhrase(term);
    return (" " + body + " ").includes(" " + phrase + " ");
  }));
  const relevantByFamily = {
    "data entry": ["excel", "data entry", "google sheets", "mis reporting", "microsoft word", "data quality", "typing", "documentation"],
    "mis reporting": ["excel", "sql", "power bi", "google sheets", "mis reporting", "data analysis", "reporting", "pivot tables", "vba"],
    inventory: ["excel", "inventory management", "data entry", "google sheets", "stock control", "warehouse management", "data quality"],
    "excel operations": ["excel", "google sheets", "mis reporting", "data entry", "data analysis", "reporting", "pivot tables", "vba"]
  };
  const allowedSkills = family ? relevantByFamily[family.key] || [] : skillCatalog;
  const relevantJobSkills = jobRequiredSkills.filter(skill => allowedSkills.includes(skill));
  const matchedRelevantSkills = matchedSkills.filter(skill => allowedSkills.includes(skill));
  const denominator = relevantJobSkills.length;
  // No explicit skill evidence is not a positive match. Keep a conservative
  // baseline so an exact title alone cannot inflate a listing above the threshold.
  const skillScore = denominator ? Math.min(1, matchedRelevantSkills.length / denominator) : 0.25;
  const missingSkills = relevantJobSkills.filter(skill => !matchedRelevantSkills.includes(skill));
  const locationText = normalizePhrase(job.location || "");
  const wantedLocation = normalizePhrase(location);
  const explicitWorldwide = ["worldwide", "anywhere", "global", "all countries"].some(term => (" " + locationText + " ").includes(" " + term + " "));
  const explicitLocationMatch = !!wantedLocation && (" " + locationText + " ").includes(" " + wantedLocation + " ");
  const locationUnknown = !explicitWorldwide && !explicitLocationMatch &&
    (!locationText || ["remote", "not specified", "unspecified", "apac", "asia pacific", "asia", "europe", "north america", "latin america"].some(term => locationText.includes(term)));
  const locationMismatch = !!wantedLocation && !explicitWorldwide && !explicitLocationMatch && !locationUnknown;
  const locationScore = !wantedLocation || explicitWorldwide || explicitLocationMatch ? 1 : locationUnknown ? 0.6 : 0.35;
  let matchScore = Math.round((roleScore * 0.4 + skillScore * 0.45 + locationScore * 0.15) * 100);
  // A high transferable-skill score must not turn a clearly unrelated title into
  // an eligible match. Require at least some role evidence in the title or description.
  // This is especially important for broad remote feeds that contain unrelated roles.
  if (rolePhrase && !titleRoleMatch && !bodyRoleMatch) matchScore = Math.min(matchScore, 64);
  // strong, directly evidenced transferable skills can still make an adjacent role relevant.
  // Country eligibility remains separate from resume relevance.
  if (locationMismatch) matchScore = Math.min(matchScore, 64);
  return {
    ...job,
    matchScore,
    matchedSkills: matchedRelevantSkills.slice(0, 15),
    missingSkills: missingSkills.slice(0, 15),
    relevantSkills: relevantJobSkills,
    matchBreakdown: { role: Math.round(roleScore * 100), skills: Math.round(skillScore * 100), location: Math.round(locationScore * 100) },
    skillEvidence: denominator ? "Explicit required-skill evidence found in listing tags or requirement sentences" : "No explicit required-skill evidence found; conservative baseline applied",
    locationEligibility: explicitWorldwide ? "Worldwide eligibility stated by listing; verify employer terms" : explicitLocationMatch ? "Requested location stated by listing; verify employer terms" : !wantedLocation ? "No location filter selected — worldwide search; verify work eligibility" : locationUnknown ? "Country eligibility unknown — verify eligibility for the selected location before applying" : "Location mismatch — verify employer requirements",
    roleEligibility: knownFamilyMismatch ? "Role family mismatch" : knownFamilyMissingFromTitle ? "Role not confirmed by job title" : requestedFamilies.length > 1 ? "Related target role families" : "Potential role-family match"
  };
}
export { scoreJob as __scoreJobForTest, canonicalJobUrl as __canonicalJobUrlForTest, matchesWorkMode as __matchesWorkModeForTest, isLocationEligible as __isLocationEligibleForTest, normalizeArbeitnow as __normalizeArbeitnowForTest, normalizeJobicy as __normalizeJobicyForTest, normalizeWorkMode as __normalizeWorkModeForTest, isStaleJob as __isStaleJobForTest };

function matchesWorkMode(job, requestedMode) {
  const wanted = String(requestedMode || "all").toLowerCase();
  if (!wanted || wanted === "all") return true;
  const mode = normalizePhrase(job.mode || "");
  if (wanted === "remote") return /remote|work from home|wfh/.test(mode);
  if (wanted === "hybrid") return /hybrid/.test(mode);
  if (wanted === "onsite") return /onsite|on site|office based|in person/.test(mode);
  return true;
}

export default async function handler(request) {
  if (request.method !== "GET") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { "Content-Type": "application/json", Allow: "GET" } });
  try {
    const url = new URL(request.url);
    const role = clean(url.searchParams.get("role"), 120);
    const skills = clean(url.searchParams.get("skills"), 1200).split(",").map(x => clean(x, 60)).filter(Boolean).slice(0, 40);
    const location = clean(url.searchParams.get("location"), 100);
    const workMode = clean(url.searchParams.get("workMode") || "all", 20).toLowerCase();
    if (!role && !skills.length) return new Response(JSON.stringify({ error: "Upload and analyse your resume or save your role and skills first." }), { status: 400, headers: { "Content-Type": "application/json" } });
    const { jobs, sources } = await getJobs();
    if (!jobs.length && !sources.length) return new Response(JSON.stringify({ live: false, jobs: [], sources: [], error: "Public job sources are temporarily unavailable." }), { status: 502, headers: { "Content-Type": "application/json" } });
    if (!jobs.length) return new Response(JSON.stringify({ live: true, jobs: [], sources, count: 0, message: "The connected public feeds returned no current listings." }), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    const modeFiltered = jobs.filter(job => matchesWorkMode(job, workMode));
    const scored = modeFiltered.map(job => scoreJob(job, role, skills, location));
    // When a location is selected, only return listings that explicitly state
    // that location or worldwide eligibility. Remote roles with no country
    // restriction remain unknown and must not be presented as location matches.
    const unknownLocationCount = location
      ? scored.filter(job => /eligibility unknown/i.test(job.locationEligibility || "")).length
      : 0;
    const locationMismatchCount = location
      ? scored.filter(job => /location mismatch/i.test(job.locationEligibility || "")).length
      : 0;
    const locationFiltered = location
      ? scored.filter(job => isLocationEligible(job, location))
      : scored;
    const ranked = locationFiltered.sort((a, b) => b.matchScore - a.matchScore);
    return new Response(JSON.stringify({
      live: true, jobs: ranked, sources, count: ranked.length,
      totalBeforeFilters: jobs.length,
      modeMatched: modeFiltered.length,
      locationMatched: ranked.length,
      unknownLocationCount,
      locationMismatchCount,
      filters: { location, workMode },
      message: location && !ranked.length
        ? "No listings explicitly confirm eligibility for this location in the connected feeds. Try a nearby region, another work mode, or worldwide search."
        : "",
      profileUsed: { role, skillsCount: skills.length, location, workMode }
    }), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response(JSON.stringify({ live: false, error: "Automatic discovery could not reach public job sources. Please retry later." }), { status: 502, headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
  }
}
