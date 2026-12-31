"use strict";

const express = require("express");
const multer = require("multer");
const mammoth = require("mammoth");
const pdfParse = require("pdf-parse");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MAX_RESUME_BYTES = 5 * 1024 * 1024;

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
app.use(express.json({ limit: "100kb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const name = String(file.originalname || "").toLowerCase();
    const validExtension = name.endsWith(".pdf") || name.endsWith(".docx");
    if (!validExtension) return cb(new Error("Only PDF and DOCX files are supported."));
    cb(null, true);
  }
});

const SKILLS = [
  "Advanced Excel", "Excel", "SQL", "Python", "Power BI", "Data Entry",
  "Communication", "Microsoft Word", "Inventory Management", "Data Analysis",
  "Java", "Google Sheets", "MIS Reporting", "VLOOKUP", "Pivot Tables"
];

function demoAnalysis(text, preferredRole = "") {
  const source = String(text || "");
  const lower = source.toLowerCase();
  const skills = SKILLS.filter(skill => lower.includes(skill.toLowerCase()));
  const checks = [
    { name: "Contact details", ok: /@|phone|mobile|\+91/i.test(source) },
    { name: "Education", ok: /bachelor|master|degree|graduate|b\.a|m\.a|education|university|college/i.test(source) },
    { name: "Experience", ok: /experience|worked|employment|internship|responsibilit|job title/i.test(source) },
    { name: "Skills", ok: skills.length >= 2 },
    { name: "Achievements", ok: /project|achievement|implemented|developed|managed|improved/i.test(source) }
  ];
  const score = Math.min(96, Math.max(30,
    35 + skills.length * 4 + (checks[1].ok ? 8 : 0) +
    (checks[2].ok ? 8 : 0) + (checks[4].ok ? 5 : 0)
  ));
  const suggestions = [];
  if (!checks[1].ok) suggestions.push("Add a clearly labelled Education section with qualification, institution and year.");
  if (!checks[2].ok) suggestions.push("Add work experience, internships or relevant volunteering with dates and responsibilities.");
  if (skills.length < 4) suggestions.push("Add relevant skills you genuinely have, using wording from your target job description.");
  if (!checks[4].ok) suggestions.push("Include measurable achievements or projects. Explain the result, not only the task.");
  suggestions.push("Use concise bullet points, consistent dates and clear section headings.");
  if (preferredRole) suggestions.push("Tailor the summary and skills section towards the " + preferredRole + " role.");
  return {
    score, skills, sections: checks, suggestions,
    charactersExtracted: source.length,
    mode: "FREE-RULE-BASED-DEMO",
    disclaimer: "Free rule-based resume review. Not generative AI or a hiring prediction."
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "ApplyzeM Free MVP" });
});

app.get("/api/config", (_req, res) => {
  res.json({
    aiAvailable: false,
    liveJobsAvailable: false,
    mode: "FREE-DEMO",
    message: "Free demo mode. No paid AI key or external job-provider credentials are configured."
  });
});

app.post("/api/analyze-resume", (req, res) => {
  upload.single("resume")(req, res, async error => {
    if (error) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      return res.status(tooLarge ? 413 : 400).json({
        error: tooLarge ? "Resume must be 5 MB or smaller." : error.message
      });
    }
    try {
      if (!req.file) return res.status(400).json({ error: "Please upload a resume." });
      const name = String(req.file.originalname || "").toLowerCase();
      let resumeText = "";
      if (name.endsWith(".pdf")) {
        const result = await pdfParse(req.file.buffer);
        resumeText = result.text || "";
      } else if (name.endsWith(".docx")) {
        const result = await mammoth.extractRawText({ buffer: req.file.buffer });
        resumeText = result.value || "";
      } else {
        return res.status(400).json({ error: "Only PDF and DOCX files are supported." });
      }
      if (!resumeText.trim()) {
        return res.status(400).json({ error: "Could not extract text. The file may be scanned or image-only." });
      }
      const analysis = demoAnalysis(resumeText, String(req.body.preferredRole || "").slice(0, 100));
      return res.json({ analysis, mode: analysis.mode });
    } catch (error) {
      console.error("Resume processing failed:", error.message);
      return res.status(500).json({ error: "Resume processing failed. Please try another PDF or DOCX file." });
    }
  });
});

const JOB_CACHE_TTL = 10 * 60 * 1000;
let jobCache = { at: 0, jobs: [] };
let jobFetchInFlight = null;

function cleanText(value, max = 500) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim().slice(0, max);
}
function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch (_) { return ""; }
}
function normalizeRemoteOk(item) {
  const url = safeHttpUrl(item.url);
  if (!url || !item.position || !item.company) return null;
  return {
    id: "remoteok-" + String(item.id || url),
    title: cleanText(item.position, 140),
    company: cleanText(item.company, 100),
    location: cleanText(item.location || "Remote", 100),
    mode: "Remote",
    tags: Array.isArray(item.tags) ? item.tags.map(x => cleanText(x, 40)).filter(Boolean).slice(0, 12) : [],
    description: cleanText(item.description || "See the employer's listing for full details.", 360),
    url,
    source: "Remote OK",
    postedAt: item.date || null
  };
}
function normalizeArbeitnow(item) {
  const url = safeHttpUrl(item.url);
  if (!url || !item.title || !item.company_name) return null;
  const location = cleanText(item.location || "Not specified", 100);
  return {
    id: "arbeitnow-" + String(item.slug || url),
    title: cleanText(item.title, 140),
    company: cleanText(item.company_name, 100),
    location,
    mode: item.remote ? "Remote" : "Onsite / check listing",
    tags: Array.isArray(item.tags) ? item.tags.map(x => cleanText(x, 40)).filter(Boolean).slice(0, 12) : [],
    description: cleanText(item.description || "See the employer's listing for full details.", 360),
    url,
    source: "Arbeitnow",
    postedAt: item.created_at ? new Date(item.created_at * 1000).toISOString() : null
  };
}
async function fetchPublicJobs() {
  if (jobCache.at && Date.now() - jobCache.at < JOB_CACHE_TTL) return jobCache.jobs;
  if (jobFetchInFlight) return jobFetchInFlight;
  jobFetchInFlight = (async () => {
    const headers = { "User-Agent": "ApplyzeM-Free-MVP/1.0 (public job discovery)" };
    const requests = await Promise.allSettled([
      fetch("https://remoteok.com/api", { headers, signal: AbortSignal.timeout(12000) }),
      fetch("https://www.arbeitnow.com/api/job-board-api", { headers, signal: AbortSignal.timeout(12000) })
    ]);
    const results = [];
    if (requests[0].status === "fulfilled" && requests[0].value.ok) {
      const data = await requests[0].value.json();
      if (Array.isArray(data)) results.push(...data.slice(1).map(normalizeRemoteOk).filter(Boolean));
    }
    if (requests[1].status === "fulfilled" && requests[1].value.ok) {
      const data = await requests[1].value.json();
      if (Array.isArray(data.data)) results.push(...data.data.map(normalizeArbeitnow).filter(Boolean));
    }
    const unique = new Map();
    for (const job of results) if (!unique.has(job.url)) unique.set(job.url, job);
    jobCache = { at: Date.now(), jobs: Array.from(unique.values()).slice(0, 150) };
    return jobCache.jobs;
  })();
  try { return await jobFetchInFlight; }
  finally { jobFetchInFlight = null; }
}

app.get("/api/jobs/search", async (req, res) => {
  try {
    const jobs = await fetchPublicJobs();
    const query = cleanText(req.query.q || "", 100).toLowerCase();
    const location = cleanText(req.query.location || "", 100).toLowerCase();
    const remoteOnly = String(req.query.remote || "") === "true";
    const filtered = jobs.filter(job => {
      const haystack = [job.title, job.company, job.location, job.description, ...job.tags].join(" ").toLowerCase();
      return (!query || haystack.includes(query)) &&
        (!location || job.location.toLowerCase().includes(location)) &&
        (!remoteOnly || job.mode === "Remote");
    });
    res.setHeader("Cache-Control", "public, max-age=60");
    res.json({
      providerConfigured: true,
      live: true,
      cached: Date.now() - jobCache.at < JOB_CACHE_TTL,
      sources: ["Remote OK", "Arbeitnow"],
      count: filtered.length,
      jobs: filtered.slice(0, 60)
    });
  } catch (error) {
    console.error("Public job search failed:", error.message);
    res.status(502).json({
      providerConfigured: true,
      live: false,
      error: "Public job sources are temporarily unavailable. Please retry later."
    });
  }
});

app.use(express.static(path.join(__dirname)));

app.use((error, _req, res, _next) => {
  console.error("Request error:", error.message);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

app.listen(PORT, () => {
  console.log("ApplyzeM Free MVP is running on port " + PORT);
});
