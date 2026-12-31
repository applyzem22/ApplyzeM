const CACHE_TTL = 10 * 60 * 1000;
let cache = { at: 0, jobs: [], sources: [] };
const clean = (v, max = 500) => String(v || "").replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim().slice(0, max);
function safeUrl(value) { try { const u = new URL(value); return ["http:", "https:"].includes(u.protocol) ? u.href : ""; } catch { return ""; } }
function normalizeRemote(item) {
  const url = safeUrl(item.url); if (!url || !item.position || !item.company) return null;
  return { id: "remoteok-" + String(item.id || url), title: clean(item.position, 140), company: clean(item.company, 100), location: clean(item.location || "Remote", 100), mode: "Remote", tags: Array.isArray(item.tags) ? item.tags.map(x => clean(x, 40)).filter(Boolean) : [], description: clean(item.description || "", 1400), url, source: "Remote OK", postedAt: item.date || null };
}
function normalizeArbeitnow(item) {
  const url = safeUrl(item.url); if (!url || !item.title || !item.company_name) return null;
  return { id: "arbeitnow-" + String(item.slug || url), title: clean(item.title, 140), company: clean(item.company_name, 100), location: clean(item.location || "Not specified", 100), mode: item.remote ? "Remote" : "Onsite / check listing", tags: Array.isArray(item.tags) ? item.tags.map(x => clean(x, 40)).filter(Boolean) : [], description: clean(item.description || "", 1400), url, source: "Arbeitnow", postedAt: item.created_at ? new Date(item.created_at * 1000).toISOString() : null };
}
async function getJobs() {
  if (cache.at && Date.now() - cache.at < CACHE_TTL) return cache;
  const sources = [
    ["Remote OK", "https://remoteok.com/api", d => Array.isArray(d) ? d.slice(1).map(normalizeRemote).filter(Boolean) : []],
    ["Arbeitnow", "https://www.arbeitnow.com/api/job-board-api", d => Array.isArray(d.data) ? d.data.map(normalizeArbeitnow).filter(Boolean) : []]
  ];
  const results = await Promise.allSettled(sources.map(async ([name, url, map]) => {
    const r = await fetch(url, { headers: { "User-Agent": "ApplyzeM/1.0 job discovery" }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(name + " unavailable");
    return { name, jobs: map(await r.json()) };
  }));
  const successful = results.filter(result => result.status === "fulfilled").map(result => result.value);
  const unique = new Map();
  for (const source of successful) for (const job of source.jobs) if (!unique.has(job.url)) unique.set(job.url, job);
  const jobs = [...unique.values()];
  if (successful.length) cache = { at: Date.now(), jobs, sources: successful.map(source => source.name) };
  return { jobs, sources: successful.map(source => source.name) };
}
function tokens(value) { return clean(value, 1200).toLowerCase().split(/[^a-z0-9+.#]+/).filter(x => x.length > 1); }
function scoreJob(job, role, skills, location) {
  const title = tokens(job.title), body = tokens([job.description, ...(job.tags || []), job.company].join(" "));
  const roleTerms = tokens(role), skillTerms = [...new Set(skills.flatMap(tokens))];
  const has = (term, list) => list.includes(term);
  const roleScore = roleTerms.length ? roleTerms.filter(t => has(t, title) || has(t, body)).length / roleTerms.length : 0.5;
  const skillScore = skillTerms.length ? skillTerms.filter(t => has(t, title) || has(t, body)).length / skillTerms.length : 0.25;
  const locationText = String(job.location || "").toLowerCase();
  const locationScore = !location || locationText.includes(location.toLowerCase()) || job.mode === "Remote" ? 1 : 0.35;
  const matchScore = Math.round((roleScore * 0.35 + skillScore * 0.5 + locationScore * 0.15) * 100);
  return { ...job, matchScore, matchedSkills: skillTerms.filter(t => has(t, title) || has(t, body)).slice(0, 15), locationEligibility: locationScore === 1 ? "Potentially relevant; verify country eligibility" : "Location may not match; verify employer requirements" };
}
export default async function handler(request) {
  if (request.method !== "GET") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { "Content-Type": "application/json", Allow: "GET" } });
  try {
    const url = new URL(request.url);
    const role = clean(url.searchParams.get("role"), 120);
    const skills = clean(url.searchParams.get("skills"), 1200).split(",").map(x => clean(x, 60)).filter(Boolean).slice(0, 40);
    const location = clean(url.searchParams.get("location"), 100);
    if (!role && !skills.length) return new Response(JSON.stringify({ error: "Upload and analyse your resume or save your role and skills first." }), { status: 400, headers: { "Content-Type": "application/json" } });
    const { jobs, sources } = await getJobs();
    if (!jobs.length) return new Response(JSON.stringify({ live: false, jobs: [], sources: [], error: "Public job sources are temporarily unavailable." }), { status: 502, headers: { "Content-Type": "application/json" } });
    const ranked = jobs.map(job => scoreJob(job, role, skills, location)).sort((a, b) => b.matchScore - a.matchScore);
    return new Response(JSON.stringify({ live: true, jobs: ranked.slice(0, 80), sources, count: ranked.length, profileUsed: { role, skillsCount: skills.length, location } }), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response(JSON.stringify({ live: false, error: "Automatic discovery could not reach public job sources. Please retry later." }), { status: 502, headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
  }
}
