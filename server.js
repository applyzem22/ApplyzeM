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

app.get("/api/jobs/search", (_req, res) => {
  res.status(503).json({
    providerConfigured: false,
    error: "Live job search is not enabled. The website uses clearly labelled sample roles."
  });
});

app.use(express.static(path.join(__dirname)));

app.use((error, _req, res, _next) => {
  console.error("Request error:", error.message);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

app.listen(PORT, () => {
  console.log("ApplyzeM Free MVP is running on port " + PORT);
});
