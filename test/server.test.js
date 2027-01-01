"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");

const port = 3217;
const base = "http://127.0.0.1:" + port;
let server;

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(base + "/api/health");
      if (response.ok) return;
    } catch (_) {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  throw new Error("ApplyzeM server did not start in time");
}

test.before(async () => {
  server = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore"
  });
  await waitForServer();
});

test.after(() => {
  if (server && !server.killed) server.kill();
});

test("health endpoint responds and includes baseline security headers", async () => {
  const response = await fetch(base + "/api/health");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "ok");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN");
});

test("config endpoint accurately reports demo-only integrations", async () => {
  const response = await fetch(base + "/api/config");
  const config = await response.json();
  assert.equal(response.status, 200);
  assert.equal(config.aiAvailable, false);
  assert.equal(config.liveJobsAvailable, false);
});

test("live job endpoint returns public listings or a clear upstream-unavailable response", async () => {
  const response = await fetch(base + "/api/jobs/search?q=analyst");
  const result = await response.json();
  assert.ok(response.status === 200 || response.status === 502);
  if (response.status === 200) {
    assert.equal(result.live, true);
    assert.ok(Array.isArray(result.jobs));
    for (const job of result.jobs) {
      assert.ok(job.title && job.company && job.source);
      assert.ok(["http:", "https:"].includes(new URL(job.url).protocol));
    }
  } else {
    assert.equal(result.live, false);
  }
});

test("resume endpoint rejects missing files", async () => {
  const response = await fetch(base + "/api/analyze-resume", { method: "POST" });
  assert.equal(response.status, 400);
});

test("resume endpoint rejects unsupported file extensions", async () => {
  const form = new FormData();
  form.append("resume", new Blob(["not a resume"]), "notes.txt");
  const response = await fetch(base + "/api/analyze-resume", { method: "POST", body: form });
  assert.equal(response.status, 400);
});

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("workspace markup has unique IDs and every tab points to a view", () => {
  const ids = [...html.matchAll(/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationbid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, new Set(ids).size, "HTML IDs must be unique");
  const idSet = new Set(ids);
  const tabs = [...html.matchAll(/<buttonvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationb[^>]*valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationbdata-tab="([^"]+)"/g)].map(match => match[1]);
  assert.ok(tabs.length >= 8, "expected the full workspace tab set");
  for (const target of tabs) assert.ok(idSet.has(target), "missing tab view: " + target);
});

test("resume text normalization preserves ordinary letters and real line breaks", () => {
  const match = html.match(/function normaliseResumeTextvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education{[valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationS]*?valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationnvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education}/);
  assert.ok(match, "normaliseResumeText must exist");
  const normalise = vm.runInNewContext("(" + match[0] + ")");
  assert.equal(normalise("Aryanvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationtSharmavalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationrvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationnExcelvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationu00a0SQL"), "Aryan Sharmavalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationnExcel SQL");
  assert.ok(normalise("Contact: aryan@example.com").includes("Contact"));
});

test("inline browser scripts parse without syntax errors", () => {
  const scripts = [...html.matchAll(/<scriptvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationb([^>]*)>([valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationS]*?)<valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/script>/gi)]
    .filter(match => !/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationbsrcvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educations*=/.test(match[1]) && !/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationbtypevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educations*=valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educations*["valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education']applicationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/ldvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+json["valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education']/i.test(match[1]))
    .map(match => match[2]);
  assert.ok(scripts.length > 0, "expected an inline application script");
  for (const source of scripts) new vm.Script(source, { filename: "index.html inline script" });
});

test("profile backup and restore controls are present", () => {
  assert.match(html, /id="exportBackup"/);
  assert.match(html, /id="importBackup"/);
  assert.match(html, /schemaVersion:1/);
  assert.match(html, /Backup restored successfully/);
});

test("pricing section clearly presents Free, Premium and Full Premium tiers", () => {
  assert.match(html, /id="pricing"/);
  assert.match(html, /₹149/);
  assert.match(html, /₹299/);
  assert.match(html, /1 job valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/ month/);
  assert.match(html, /3 jobs valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/ day/);
  assert.match(html, /All eligible jobs in one bulk workflow/);
  assert.match(html, /checkout is not active yet/i);
  assert.match(html, /server-verified subscription activation/);
});

test("profile stores education and uses it to prefill Auto-Apply", () => {
  assert.match(html, /id="profileEducation"/);
  assert.match(html, /profileEducation:pvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.education/);
  assert.match(html, /education:valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education$valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education('#profileEducation'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.trimvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/);
});

test("profile education survives backup restore and is available to Auto-Apply", () => {
  assert.match(html, /profileEducation:pvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.education/);
  assert.match(html, /education:valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education$valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education('#profileEducation'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.trimvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/);
  assert.match(html, /valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education['name','email','phone','location','targetRole','education','experience','skills'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education]/);
});

test("account password UI distinguishes account creation from sign-in", () => {
  assert.match(html, /id="cloudPasswordHelp"/);
  const source = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  assert.match(source, /cloudPassword"valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.autocomplete = "new-password"/);
  assert.match(source, /cloudPassword"valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.autocomplete = "current-password"/);
});

test("Android resume chooser supports PDF and DOCX and returns the selected URI", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "android", "app", "src", "main", "java", "com", "applyzem", "app", "MainActivity.java"), "utf8");
  assert.match(source, /onShowFileChooser/);
  assert.match(source, /Intentvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.ACTION_OPEN_DOCUMENT/);
  assert.match(source, /applicationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/pdf/);
  assert.match(source, /applicationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/vndvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.openxmlformats-officedocumentvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.wordprocessingmlvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.document/);
  assert.match(source, /filePathCallbackvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.onReceiveValuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(resultsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
});

test("job discovery score separates a relevant role from an unrelated role", async () => {
  const { __scoreJobForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const profile = ["Excel", "Data Entry"];
  const strong = __scoreJobForTest({
    title: "Data Entry Operator",
    company: "Example Services",
    location: "India",
    tags: ["Excel", "Data Entry"],
    description: "Requirements: Excel and data entry are required."
  }, "Data Entry Operator", profile, "India");
  const weak = __scoreJobForTest({
    title: "Senior Software Engineer",
    company: "Example Tech",
    location: "India",
    tags: ["Java", "Kubernetes"],
    description: "Build distributed backend systems."
  }, "Data Entry Operator", profile, "India");
  assert.ok(strong.matchScore >= 75);
  assert.ok(weak.matchScore < 50);
  assert.deepEqual(Object.keys(strong.matchBreakdown).sort(), ["location", "role", "skills"]);
});

test("Auto-Apply queue exposes estimated score components and never claims automatic submission", () => {
  assert.match(html, /Score breakdown:/);
  assert.match(html, /ESTIMATED MATCH/);
  assert.match(html, /cannot safely auto-fill or submit every third-party website/i);
  assert.match(html, /You must review each employer form and submit it yourself/i);
});

test("top navigation routes jobs and tracker links to workspace tabs", () => {
  assert.match(html, /jobs:'jobsView'/);
  assert.match(html, /tracker:'trackerView'/);
  assert.match(html, /'dashboardView','alertsView'/);
});

test("public resume review is local-first and cloud account controls remain available", () => {
  assert.match(html, /free, private, browser-based resume review/);
  assert.match(html, /Your resume text stays on this device/);
  assert.equal(html.includes("aiResumeConsent"), false);
  assert.equal(html.includes("runAiAnalysis"), false);
  assert.equal(html.includes("/api/ai-resume-analysis"), false);
  assert.match(html, /id="cloudSignUp"/);
  assert.match(html, /id="cloudSignIn"/);
  assert.match(html, /id="cloudSyncNow"/);
  assert.match(html, /cloud-authvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.js/);
});

test("AI function keeps provider key server-side and caps resume input", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "ai-resume-analysis.mjs"), "utf8");
  assert.match(source, /processvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.envvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.OPENAI_API_KEY/);
  assert.match(source, /resumeTextvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.length > 24000/);
  assert.match(source, /Method not allowed/);
  assert.doesNotMatch(source, /consolevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.(log|error).*resumeText/);
});

test("Supabase schema enforces per-user row-level security", () => {
  const fs = require("node:fs");
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "202612310001_initial.sql"), "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /authvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.uidvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education) = user_id/g);
  assert.match(sql, /to authenticated/g);
  assert.doesNotMatch(sql, /service_role/i);
});

test("job matcher includes role, experience and skill alias signals", () => {
  assert.match(html, /const skillScore=wantedvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.length/);
  assert.match(html, /experienceScore/);
  assert.match(html, /roleScore/);
});

test("AI function validates the returned schema and bounds provider output", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "ai-resume-analysis.mjs"), "utf8");
  assert.match(source, /function validAnalysis/);
  assert.match(source, /Numbervalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.isIntegervalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.scorevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /max_tokens: 1400/);
  assert.match(source, /Request is too large/);
});

test("live job search tokenizes multi-word queries and normalizes whitespace", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-search.mjs"), "utf8");
  assert.ok(source.includes("split(/[^a-z0-9+.#]+/)"));
  assert.ok(source.includes('.replace(/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educations+/g, " ")'));
  assert.ok(source.includes("terms.some(term => haystack.includes(term))"));
});

test("location-filtered live job search keeps remote roles visible and reports actual sources", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-search.mjs"), "utf8");
  assert.match(source, /function matchesLocationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(job, requestedLocationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /return jobvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.mode === "Remote"/);
  assert.match(source, /return valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education{ jobs: normalized, sources: successfulvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.mapvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(result => resultvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.namevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education) valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education}/);
  assert.match(source, /const valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education{ jobs, sources valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education} = await loadJobsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /sources, count: filteredvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.length/);
  assert.match(source, /totalAvailable: jobsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.length/);
});

test("Vercel deployment exposes the production API adapters and legacy function rewrites", () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "vercel.json"), "utf8"));
  const rewrites = config.rewrites.map(item => item.source + " -> " + item.destination).join("valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationn");
  assert.ok(rewrites.includes("/.netlify/functions/app-config -> /api/app-config"));
  assert.ok(rewrites.includes("/.netlify/functions/ai-resume-analysis -> /api/ai-resume-analysis"));
  assert.ok(rewrites.includes("/.netlify/functions/jobs-search -> /api/jobs-search"));
  for (const file of ["api/app-config.mjs", "api/ai-resume-analysis.mjs", "api/jobs-search.mjs", "api/_adapter.mjs"]) {
    assert.ok(fs.existsSync(path.join(__dirname, "..", file)), "missing Vercel adapter: " + file);
  }
});

test("cloud setup guidance refers to hosting environment rather than Netlify only", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  assert.match(source, /hosting project environment variables for Production/);
  assert.doesNotMatch(source, /Configure SUPABASE_URL and SUPABASE_ANON_KEY in Netlify/);
});

test("job discovery rejects URLs containing embedded credentials",()=>{
 const source=fs.readFileSync(path.join(__dirname,"..","netlify","functions","jobs-discover.mjs"),"utf8");
 assert.match(source,/!uvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.username && !uvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.password/);
});
test("selecting an Auto-Apply job moves to its correct ten-job page",()=>{
 assert.match(html,/const targetPage=Mathvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.floorvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(indexvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/AUTO_QUEUE_PAGE_SIZEvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+1/);
 assert.match(html,/ifvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(targetPage!==autoQueuePagevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education{autoQueuePage=targetPage;renderAutoApplyQueuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education);valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education}/);
});
test("automatic job discovery ranks public listings from saved resume profile fields", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "vercel.json"), "utf8"));
  assert.match(source, /function scoreJob/);
  assert.match(source, /valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.replacevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/g, " "valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /successfulvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.mapvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(source => sourcevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.namevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /if valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(successfulvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.lengthvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education) cache =/);
  assert.match(source, /matchedSkills/);
  assert.match(source, /locationEligibility/);
  assert.ok(config.rewrites.some(item => item.source === "/api/jobs/discover" && item.destination === "/api/jobs-discover"));
  assert.ok(fs.existsSync(path.join(__dirname, "..", "api", "jobs-discover.mjs")));
  assert.match(html, /id="discoverMyJobs"/);
  assert.match(html, /async function discoverMyJobs/);
});

test("Auto-Apply shows every ranked eligible job with ten jobs per numbered page", () => {
  assert.match(html, /const AUTO_QUEUE_PAGE_SIZE=10/);
  assert.match(html, /data-queue-page/);
  assert.match(html, /autoQueuePage/);
  assert.match(html, /sorted highest to lowest/);
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /jobs: ranked,/);
  assert.doesNotMatch(source, /jobs: rankedvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0, 80valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
});

test("bulk application review queues eligible jobs and prepares the first ranked job", () => {
  assert.match(html, /function queueAllClearedJobsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /Batch ready:/);
  assert.match(html, /prepareLiveApplicationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(autoApplyQueuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education[nextvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education]valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.id,truevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /after you confirm a submission, the next eligible job will be prepared/);
  assert.match(html, /Submission marked Applied based on your confirmation/);
  assert.match(html, /riskvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.permissionRequired&&!jvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.userPermissionGranted/);
});

test("Auto-Apply can discover the best live vacancy from the saved resume profile", () => {
  assert.match(html, /id="autoFindBestJob"/);
  assert.match(html, /id="autoSelectedJobSummary"/);
  assert.match(html, /id="autoJobTitle" type="hidden"/);
  assert.doesNotMatch(html, /label for="autoJobDescription"/);
  assert.match(html, /async function findBestJobForAutoApplyvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/apivalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/jobsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/discovervalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?/);
  assert.match(html, /selectAutoQueueJobvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /ifvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(!autoApplyQueuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.lengthvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education).*findBestJobForAutoApplyvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
});

test("live job cards prepare application details and protect tracker from duplicate submissions", () => {
  assert.ok(html.includes("function prepareLiveApplication(id,navigate=true)"));
  assert.match(html, /onclick="prepareLiveApplication/);
  assert.match(html, /windowvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.applyzemPreparedLiveJobId/);
  assert.match(html, /User confirmed submission on employer website/);
  assert.match(html, /xvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.link===preparedApplicationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.url/);
});

test("Vercel frontend calls native API routes directly", () => {
  const cloud = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(cloud, /fetchvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education("valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/apivalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/app-config"/);
  assert.equal(html.includes("/api/ai-resume-analysis"), false);
});


test("Vercel Supabase Auth diagnostic checks connectivity server-side without exposing the key", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "api", "supabase-auth-health.mjs"), "utf8");
  assert.ok(source.includes("process.env.SUPABASE_ANON_KEY"));
  assert.ok(source.includes("/auth/v1/health"));
  assert.ok(source.includes("Authorization: valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education"Bearer valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education" + key"));
  assert.ok(!source.includes("supabaseAnonKey:"));
});


test("Auto-Apply prefills editable contact, education, experience and skills from local resume extraction", () => {
  assert.match(html, /function extractResumeDetailsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(text,skills,targetRolevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /applyzemResumeDetails/);
  assert.match(html, /id="refreshResumeDetails"/);
  assert.match(html, /id="autoEducation"/);
  assert.match(html, /id="autoExperience"/);
  assert.match(html, /rvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.email/);
  assert.match(html, /rvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.phone/);
  assert.match(html, /rvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.skillsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.join/);
  assert.match(html, /education:valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education$valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education('#autoEducation'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.value/);
});

test("cloud sync preserves local workspace data and merges it with cloud data", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  for (const phrase of ["function mergeApplications(cloudRows, localRows)", "const mergedProfile =", "const mergedApplications =", "if (syncInFlight) return syncInFlight", "Device and cloud data were safely combined"]) {
    assert.ok(source.includes(phrase), "missing cloud safety behavior: " + phrase);
  }
});

test("automatic discovery exposes score breakdown and distinguishes empty feeds from outages", () => { const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8"); const page = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"); assert.ok(source.includes("matchBreakdown: { role:")); assert.ok(source.includes("missingSkills")); assert.ok(source.includes("if (!jobs.length && !sources.length)")); assert.ok(page.includes("j.matchBreakdown.role")); });

test("Auto-Apply builds a threshold-based queue and guided batch workflow with per-job risk consent", () => {
  assert.match(html, /id="autoMinMatch"/);
  assert.match(html, /value="70" selected/);
  assert.match(html, /id="autoQueueList"/);
  assert.match(html, /id="startAutoQueue"/);
  assert.ok(html.includes("autoApplyQueue=liveJobResults.filter(j=>safeJobUrl(j.url)&&Number(j.matchScore)>=threshold)"));
  assert.ok(html.includes("function renderAutoApplyQueue()"));
  assert.ok(html.includes("function selectAutoQueueJob(index)"));
  assert.ok(html.includes("prepareLiveApplication(selected.id,true)"));
  assert.ok(html.includes("risk-review-required") || html.includes("permissionRequired"));
  assert.ok(html.includes("grantRiskPermission"));
  assert.ok(html.includes("rejectRiskJob"));
  assert.match(html, /Queue completed/);
  assert.match(html, /ApplyzeM did not submit the form/);
});
test('live job preparation accepts short but non-empty employer descriptions', () => {
  assert.match(html, /ifvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(!descvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education{outvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.innerHTML=/);
  assert.doesNotMatch(html, /descvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.lengthvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educations*<valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educations*80/);
});


test('Auto-Apply uses the verified skills currently visible in its form and explains empty results', () => {
  assert.match(html, /const visibleSkills=Stringvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education$valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education('#autoResumeSkills'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|''valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /const raw=visibleSkillsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.lengthvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?visibleSkills:savedSkills/);
  assert.match(html, /best score 'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+bestvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+'%/);
  assert.match(html, /The connected feeds returned no listings/);
});


test('job matching groups equivalent Excel skills and recognizes adjacent data-operations roles', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /"advanced excel": "excel"/);
  assert.match(source, /"vlookup": "excel"/);
  assert.match(source, /const ROLE_FAMILIES =/);
  assert.match(source, /data operations/);
  assert.match(source, /const titleRoleMatch = alternativesvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.some/);
});


test('job discovery does not hard-cap an unconfirmed title when required-skill evidence supports an adjacent role', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'netlify', 'functions', 'jobs-discover.mjs'), 'utf8');
  assert.doesNotMatch(source, /if valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(knownFamilyMismatchvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education) matchScore = Mathvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.minvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(matchScore, 64valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /strong, directly evidenced transferable skills can still make an adjacent role relevant/);
});

test('empty Auto-Apply queue disables its batch queue button', () => {
  assert.match(html, /startvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.disabled=total===0/);
  assert.match(html, /No eligible jobs found/);
});

test('resume score is independent of target-role wording across devices', () => {
  const match = html.match(/function analyseTextvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(text,rolevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education{[valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationS]*?valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationnvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education}/);
  assert.ok(match);
  assert.match(match[0], /targetRole:6/);
  assert.doesNotMatch(match[0], /targetRole:roleWords/);
  assert.match(html, /RESUME_ANALYSIS_VERSION='2valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.2valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.0'/);
});

test('Auto-Apply keeps manually saved applicant name and improves flattened PDF name extraction', () => {
  assert.match(html, /const name=pvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.namevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|rvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.namevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education$valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education('#autoName'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.trimvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /splitvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0,3valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.joinvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(' 'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education$valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education('#letterName'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.value=name/);
});


test('Himalayas India remote feed is integrated with its required application link and attribution', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.ok(source.includes("https://himalayas.app/jobs/api/search?sort=recent&page=1"));
  assert.match(source, /safeUrlvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(itemvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.applicationLinkvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /source: "Himalayas valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(himalayasvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.appvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)"/);
  assert.match(source, /dvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.jobsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education) valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education? dvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.jobsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.mapvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(normalizeHimalayasvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
});


test('job discovery infers multiple relevant role families when the saved target role is blank', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /const inferredRoles = !rolePhrase valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education? ROLE_FAMILIESvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.filter/);
  assert.match(source, /groupvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.key === "data entry"/);
  assert.match(source, /groupvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.key === "mis reporting"/);
  assert.match(source, /groupvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.key === "inventory"/);
  assert.match(source, /titleRoleMatch valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education? 0valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.88/);
});


test('resume name extraction handles PDF text flattened onto one line with contact details', () => {
  assert.match(html, /const firstBlock=Stringvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(textvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|''valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0,260valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /const nameLead=firstBlockvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.splitvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationb/);
  assert.match(html, /nameLeadvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.splitvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0,3valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.joinvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(' 'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /const nameCandidate=nameLeadvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.splitvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0,3valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.joinvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(' 'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|linesvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0,8valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /const name=valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education^valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education[A-Za-zvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education]/);
});

test('Jobicy APAC public remote jobs feed is normalized and attributed', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.ok(source.includes("https://jobicy.com/api/jobs?count=100&geo=anywhere&tag=data%20entry,excel,inventory,reporting,operations,back%20office,stock%20control"));
  assert.match(source, /function normalizeJobicyvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(itemvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education["Jobicy relevant remote roles"/);
  assert.match(source, /dvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.jobsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.mapvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(normalizeJobicyvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
});


test('job matching scores candidate skills against job requirements, not every resume skill', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /const evidenceText = normalizePhrase/);
  assert.match(source, /const relevantJobSkills = jobRequiredSkillsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.filtervalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(skill => allowedSkillsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.includesvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(skillvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /const matchedRelevantSkills = matchedSkillsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.filtervalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(skill => allowedSkillsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.includesvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(skillvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /const denominator = relevantJobSkillsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.length/);
  assert.match(source, /matchedSkills: matchedRelevantSkillsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0, 15valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /relevantSkills: relevantJobSkills/);
  assert.doesNotMatch(source, /const scoreSkills = relevantSkills/);
});


test('resume name extraction stops before skill and section headings', () => {
  assert.match(html, /const nameLead=firstBlockvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.splitvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationbvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?:MISvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|Excelvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|SQLvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|Power BIvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|Data Entry/);
  assert.match(html, /nameLeadvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.splitvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0,3valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
});


test('resume name candidate prioritizes the clean lead before skill and section headings', () => {
  assert.match(html, /const nameCandidate=nameLeadvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.splitvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.educationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education+valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0,3valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.joinvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(' 'valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|linesvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.slicevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(0,8valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /Projectsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|Certificationsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|Contact/);
  assert.match(html, /replacevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education^valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?:resumevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|curriculum vitaevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|profilevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education|namevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
});


test('selecting an Auto-Apply queue item opens and focuses the application review panel', () => {
  assert.ok(html.includes("function prepareLiveApplication(id,navigate=true)"));
  assert.ok(html.includes("function selectAutoQueueJob(index)"));
  assert.ok(html.includes("prepareLiveApplication(selected.id,true)"));
  assert.ok(html.includes("if(navigate)go('autoApplyView')"));
  assert.ok(html.includes("prepareLiveApplication(autoApplyQueue[next].id,false)"));
});

test("live Auto-Apply risk screening matches the engine for fee denials and unclear employers",()=>{
  assert.ok(html.includes("const feeSignalText=blob.replace"));
  assert.ok(html.includes("add(2,'Employer identity is missing or unclear.')"));
  assert.ok(html.includes("function grantRiskPermission(index)"));
  assert.ok(html.includes("function rejectRiskJob(index)"));
  assert.ok(html.includes("selected.risk?.permissionRequired&&!selected.userPermissionGranted"));
  assert.ok(html.includes("Permission recorded for this job only"));
});


test("automatic discovery caps unrelated known role families below the 70 percent queue threshold", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /const knownFamilyMismatch =/);
  assert.match(source, /const knownFamilyMissingFromTitle =/);
  assert.doesNotMatch(source, /if valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(knownFamilyMismatchvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education) matchScore = Mathvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.minvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(matchScore, 64valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /roleEligibility:/);
});

test("Auto-Apply batch action queues every cleared match without forced scrolling", () => {
  assert.match(html, /function queueAllClearedJobsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /Batch ready:/);
  assert.match(html, /Start bulk application review/);
  assert.ok(html.includes("$('#startAutoQueue').addEventListener('click',()=>{"));
  assert.ok(html.includes('queueAllClearedJobs();'));
});

test("manual scoring stays conservative while live listings reuse their discovery score", () => {
  assert.match(html, /const heuristicMatch=!foundvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.lengthvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?0:valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(requiredvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.lengthvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education?Mathvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.round/);
  assert.match(html, /Mathvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.minvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(69,Mathvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.roundvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(preferredScorevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education*69valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(html, /const isCurrentLiveJob=!!windowvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.applyzemPreparedLiveJobId&&safeJobUrlvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(rawUrlvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)===windowvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.applyzemPreparedLiveUrl/);
  assert.match(html, /const eligible=match>=75&&missingRequiredvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.length===0/);
});


test("automatic discovery counts skills only from job tags or explicit requirement sentences", async () => {
  const { __scoreJobForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const base = { title: "MIS Executive", company: "Example", location: "India", mode: "Onsite", tags: [], url: "https://example.com/job", source: "Test" };
  const explicit = __scoreJobForTest({ ...base, tags: ["Excel"], description: "Candidates must have SQL experience. Power BI is mentioned as a future team project." }, "MIS Executive", ["Excel", "SQL", "Power BI"], "India");
  assert.deepEqual(explicit.matchedSkills.sort(), ["excel", "sql"]);
  assert.ok(!explicit.relevantSkills.includes("power bi"), "non-requirement mentions must not be counted as required skills");
  const generic = __scoreJobForTest({ ...base, description: "Our team uses Excel, SQL and Power BI across several departments." }, "MIS Executive", ["Excel", "SQL", "Power BI"], "India");
  assert.deepEqual(generic.matchedSkills, []);
  assert.ok(generic.matchScore < 75, "generic description mentions must not create an eligible high match");
});

test("automatic discovery separates selected-country eligibility from resume relevance and defaults to worldwide", async () => {
  const { __scoreJobForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const job = { title: "MIS Executive", company: "Example", location: "Remote", mode: "Remote", tags: ["Excel", "SQL"], description: "Must have Excel and SQL experience.", url: "https://example.com/job", source: "Test" };
  const selected = __scoreJobForTest(job, "MIS Executive", ["Excel", "SQL"], "India");
  assert.equal(selected.locationEligibility, "Country eligibility unknown — verify eligibility for the selected location before applying");
  assert.ok(selected.matchScore >= 75, "a strong role and skill match should remain queue-eligible while country eligibility is separately flagged");
  const worldwide = __scoreJobForTest({ ...job, location: "Germany" }, "MIS Executive", ["Excel", "SQL"], "");
  assert.equal(worldwide.matchBreakdown.location, 100, "no location preference must not penalise jobs in any country");
  assert.match(worldwide.locationEligibility, /worldwide search/);
});

test("APAC remote listings are treated as eligibility-unknown, not automatically India-eligible or mismatched", async () => {
  const { __scoreJobForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const job = { title: "MIS Executive", company: "Example", location: "APAC", mode: "Remote", tags: ["Excel", "SQL"], description: "Must have Excel and SQL experience.", url: "https://example.com/job", source: "Jobicy" };
  const scored = __scoreJobForTest(job, "MIS Executive", ["Excel", "SQL"], "India");
  assert.equal(scored.locationEligibility, "Country eligibility unknown — verify eligibility for the selected location before applying");
  assert.ok(scored.matchScore >= 75);
});

test("automatic discovery accepts explicit India or worldwide eligibility but caps confirmed location mismatches", async () => {
  const { __scoreJobForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const base = { title: "MIS Executive", company: "Example", mode: "Remote", tags: ["Excel", "SQL"], description: "Must have Excel and SQL experience.", url: "https://example.com/job", source: "Test" };
  const india = __scoreJobForTest({ ...base, location: "India" }, "MIS Executive", ["Excel", "SQL"], "India");
  const worldwide = __scoreJobForTest({ ...base, location: "Worldwide" }, "MIS Executive", ["Excel", "SQL"], "India");
  const mismatch = __scoreJobForTest({ ...base, location: "Germany" }, "MIS Executive", ["Excel", "SQL"], "India");
  assert.ok(india.matchScore >= 75);
  assert.match(worldwide.locationEligibility, /Worldwide eligibility stated/);
  assert.ok(worldwide.matchScore >= 75);
  assert.ok(mismatch.matchScore <= 64);
});


test("LinkedIn, Indeed and Naukri adapters are selected by exact host and expose conservative field maps", () => {
  const adapterSource = fs.readFileSync(path.join(__dirname, "..", "extension", "platform-adapters.js"), "utf8");
  const popupSource = fs.readFileSync(path.join(__dirname, "..", "extension", "popup.js"), "utf8");
  const popupHtml = fs.readFileSync(path.join(__dirname, "..", "extension", "popup.html"), "utf8");
  const context = { URL, globalThis: {} };
  vm.runInNewContext(adapterSource, context);
  const api = context.globalThis.ApplyzeMAdapters;
  assert.equal(api.forHost("https://www.linkedin.com/jobs/view/1").id, "linkedin");
  assert.equal(api.forHost("https://indeed.com/viewjob?jk=1").id, "indeed");
  assert.equal(api.forHost("https://www.naukri.com/job-listings/1").id, "naukri");
  assert.equal(api.forHost("https://evilnaukri.com/job").id, "direct");
  assert.ok(api.forHost("https://naukri.com").terms.phone.includes("mobile number"));
  assert.match(popupSource, /windowvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.ApplyzeMAdaptersvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.forHostvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(tabvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.urlvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(popupSource, /args:valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education[profile,adaptervalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education]/);
  assert.match(popupHtml, /platform-adaptersvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.js/);
  assert.match(popupSource, /Review every field and submit manually/i);
  assert.match(popupSource, /CAPTCHA or security check/);
  assert.match(popupSource, /requiredMissing/);
});

test('multi-role profiles recognise data-entry and inventory families without a false mismatch cap', async () => {
  const { __scoreJobForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const job = {
    title: "Inventory Assistant",
    company: "Example",
    location: "India",
    mode: "Remote",
    tags: ["Excel", "Inventory Management", "Data Entry"],
    description: "Requirements: Excel, inventory management and data entry experience.",
    url: "https://example.com/inventory-assistant",
    source: "Test"
  };
  const scored = __scoreJobForTest(job, "Data Entry Operator / Stock Manager", ["Excel", "Inventory Management", "Data Entry"], "India");
  assert.equal(scored.roleEligibility, "Related target role families");
  assert.ok(scored.matchScore >= 70, "transferable inventory/data-entry evidence should be scored, not hard-capped as a mismatch");
  assert.equal(scored.matchBreakdown.location, 100);
});


test("navigation exposes direct desktop links, five mobile destinations and secondary More menu", () => {
  assert.match(html, /class="[^"]*desktop-primary-nav"/);
  assert.match(html, /id="mobileBottomNav"/);
  for (const label of ["Home","Jobs","Saved","Auto-Apply","More"]) assert.match(html, new RegExp(">"+label+"<"));
  for (const label of ["My Profile","Plans &amp; Payments","Job Alerts","Application Assistant","Account &amp; Cloud Sync","Settings &amp; Help"]) assert.ok(html.includes(label), "missing More menu item: " + label);
  assert.match(html, /function toggleMoreMenu/);
});
test("signed-in account panel hides credentials and shows sync/sign-out actions", () => {
  assert.match(html, /id="cloudCredentials"/);
  const source = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  assert.match(source, /credentialsvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.classListvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.togglevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education("hidden", !!valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /passwordHelpvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.classListvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.togglevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education("hidden", !!valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)/);
  assert.match(source, /headingvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.textContent = value valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education? "Your account"/);
});
test("resume extraction prefills editable profile fields without overwriting user-entered values", () => {
  assert.match(html, /profileEducation:valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(pvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.education,valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education/);
  assert.match(html, /profileExperience:valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(pvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.experience,rvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.experience/);
  assert.match(html, /ifvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(el&&!elvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.valuevalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.trimvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education(valueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)&&valvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education)elvalueconst name=value\(p\.name,r\.name(pconst name=value\(p\.name,r\.name.education,rconst name=value\(p\.name,r\.name.education.value=val/);
});
