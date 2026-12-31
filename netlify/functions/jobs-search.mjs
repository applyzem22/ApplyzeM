const CACHE_TTL = 10 * 60 * 1000;
let cache = { at: 0, jobs: [], sources: [] };

function clean(value, max = 400) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function httpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch { return ""; }
}
function remoteOk(item) {
  const url = httpUrl(item.url);
  if (!url || !item.position || !item.company) return null;
  return {
    id: "remoteok-" + String(item.id || url),
    title: clean(item.position, 140),
    company: clean(item.company, 100),
    location: clean(item.location || "Remote", 100),
    mode: "Remote",
    tags: Array.isArray(item.tags) ? item.tags.map(x => clean(x, 40)).filter(Boolean).slice(0, 12) : [],
    description: clean(item.description || "See the employer listing for details.", 360),
    url, source: "Remote OK", postedAt: item.date || null
  };
}
function arbeitnow(item) {
  const url = httpUrl(item.url);
  if (!url || !item.title || !item.company_name) return null;
  return {
    id: "arbeitnow-" + String(item.slug || url),
    title: clean(item.title, 140),
    company: clean(item.company_name, 100),
    location: clean(item.location || "Not specified", 100),
    mode: item.remote ? "Remote" : "Onsite / check listing",
    tags: Array.isArray(item.tags) ? item.tags.map(x => clean(x, 40)).filter(Boolean).slice(0, 12) : [],
    description: clean(item.description || "See the employer listing for details.", 360),
    url, source: "Arbeitnow",
    postedAt: item.created_at ? new Date(item.created_at * 1000).toISOString() : null
  };
}
async function loadJobs() {
  if (cache.at && Date.now() - cache.at < CACHE_TTL) return { jobs: cache.jobs, sources: cache.sources };
  const headers = { "User-Agent": "ApplyzeM-Free-MVP/1.0" };
  const endpoints = [
    ["Remote OK", "https://remoteok.com/api", data => Array.isArray(data) ? data.slice(1).map(remoteOk).filter(Boolean) : []],
    ["Arbeitnow", "https://www.arbeitnow.com/api/job-board-api", data => Array.isArray(data.data) ? data.data.map(arbeitnow).filter(Boolean) : []]
  ];
  const results = await Promise.allSettled(endpoints.map(async ([name, endpoint, map]) => {
    const response = await fetch(endpoint, { headers, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(name + " returned HTTP " + response.status);
    return { name, jobs: map(await response.json()) };
  }));
  const successful = results.filter(result => result.status === "fulfilled").map(result => result.value);
  const jobs = successful.flatMap(result => result.jobs);
  const unique = new Map();
  for (const job of jobs) if (!unique.has(job.url)) unique.set(job.url, job);
  const normalized = Array.from(unique.values()).slice(0, 150);
  if (successful.length) cache = { at: Date.now(), jobs: normalized, sources: successful.map(result => result.name) };
  return { jobs: normalized, sources: successful.map(result => result.name) };
}
function queryTerms(value) {
  const aliases = { "ms": "microsoft", "powerbi": "power bi", "spreadsheet": "excel", "spreadsheets": "excel", "mis": "reporting" };
  return clean(value, 100).toLowerCase().split(/[^a-z0-9+.#]+/).filter(Boolean).map(x => aliases[x] || x).filter(x => x.length > 1);
}
function matchesLocation(job, requestedLocation) {
  if (!requestedLocation) return true;
  const actual = job.location.toLowerCase();
  if (actual.includes(requestedLocation)) return true;
  // Public remote feeds often omit country eligibility. Keep remote roles visible
  // for a country search, but label them Remote so applicants verify eligibility.
  return job.mode === "Remote";
}
export default async (request) => {
  if (request.method !== "GET") return new Response(JSON.stringify({ error: "Method not allowed" }), {
    status: 405, headers: { "Content-Type": "application/json", "Allow": "GET" }
  });
  try {
    const url = new URL(request.url);
    const terms = queryTerms(url.searchParams.get("q"));
    const location = clean(url.searchParams.get("location"), 100).toLowerCase();
    const remoteOnly = url.searchParams.get("remote") === "true";
    const { jobs, sources } = await loadJobs();
    const filtered = jobs.filter(job => {
      const haystack = [job.title, job.company, job.location, job.description, ...job.tags].join(" ").toLowerCase();
      const queryMatches = !terms.length || terms.some(term => haystack.includes(term));
      return queryMatches && matchesLocation(job, location) && (!remoteOnly || job.mode === "Remote");
    });
    if (!jobs.length && !sources.length) return new Response(JSON.stringify({ live: false, sources: [], count: 0, jobs: [], error: "Public job sources are temporarily unavailable. Please retry later." }), {
      status: 502, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
    });
    return new Response(JSON.stringify({ live: true, sources, count: filtered.length, totalAvailable: jobs.length, jobs: filtered.slice(0, 60), message: filtered.length ? "" : "No listings match these filters yet. Try a broader role or location; remote roles may have country restrictions." }), {
      status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff" }
    });
  } catch {
    return new Response(JSON.stringify({ live: false, error: "Public job sources are temporarily unavailable. Please retry later." }), {
      status: 502, headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" }
    });
  }
};
