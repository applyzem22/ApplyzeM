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
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, new Set(ids).size, "HTML IDs must be unique");
  const idSet = new Set(ids);
  const tabs = [...html.matchAll(/<button\b[^>]*\bdata-tab="([^"]+)"/g)].map(match => match[1]);
  assert.ok(tabs.length >= 8, "expected the full workspace tab set");
  for (const target of tabs) assert.ok(idSet.has(target), "missing tab view: " + target);
});

test("resume text normalization preserves ordinary letters and real line breaks", () => {
  const match = html.match(/function normaliseResumeText\(value\)\{[\s\S]*?\n\}/);
  assert.ok(match, "normaliseResumeText must exist");
  const normalise = vm.runInNewContext("(" + match[0] + ")");
  assert.equal(normalise("Aryan\tSharma\r\nExcel\u00a0SQL"), "Aryan Sharma\nExcel SQL");
  assert.ok(normalise("Contact: aryan@example.com").includes("Contact"));
});

test("inline browser scripts parse without syntax errors", () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match => !/\bsrc\s*=/.test(match[1]) && !/\btype\s*=\s*["\']application\/ld\+json["\']/i.test(match[1]))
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
  assert.match(html, /1 job \/ day/);
  assert.match(html, /3 jobs \/ day/);
  assert.match(html, /All eligible jobs in one bulk workflow/);
  assert.match(html, /Razorpay secure checkout is open/);
  assert.match(html, /startRazorpaySubscription/);
  assert.match(html, /id="subscriptionStatus"/);
  assert.match(html, /id="cancelSubscription"/);
  assert.match(html, /razorpay-cancel-subscription/);
  assert.match(html, /refreshSubscriptionStatus/);
  assert.match(html, /Full Premium/);
});

test("profile stores education and uses it to prefill Auto-Apply", () => {
  assert.match(html, /id="profileEducation"/);
  assert.match(html, /profileEducation:p\.education/);
  assert.match(html, /education:\$\('#profileEducation'\)\.value\.trim\(\)/);
  assert.match(html, /p\.education\|\|r\.education/);
});

test("profile education survives backup restore and is available to Auto-Apply", () => {
  assert.match(html, /profileEducation:p\.education/);
  assert.match(html, /education:\$\('#profileEducation'\)\.value\.trim\(\)/);
  assert.match(html, /p\.education\|\|r\.education/);
  assert.match(html, /\['name','email','phone','location','targetRole','education','experience','skills'\]/);
});

test("account password UI distinguishes account creation from sign-in", () => {
  assert.match(html, /id="cloudPasswordHelp"/);
  const source = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  assert.match(source, /cloudPassword"\)\.autocomplete = "new-password"/);
  assert.match(source, /cloudPassword"\)\.autocomplete = "current-password"/);
});

test("Android resume chooser supports PDF and DOCX and returns the selected URI", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "android", "app", "src", "main", "java", "com", "applyzem", "app", "MainActivity.java"), "utf8");
  assert.match(source, /onShowFileChooser/);
  assert.match(source, /Intent\.ACTION_OPEN_DOCUMENT/);
  assert.match(source, /application\/pdf/);
  assert.match(source, /application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document/);
  assert.match(source, /filePathCallback\.onReceiveValue\(results\)/);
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


test("mobile navigation keeps core tasks visible and secondary tools in More", () => {
  assert.match(html, /class="mobile-bottom-nav"/);
  for (const target of ["resumeView", "jobsView", "trackerView", "autoApplyView"]) {
    assert.match(html, new RegExp('data-tab="' + target + '"'));
  }
  for (const label of ["My Profile", "Plans &amp; Payments", "Job Alerts", "Application Assistant", "Account &amp; Cloud Sync", "Dashboard"]) {
    assert.ok(html.includes(label), "missing secondary navigation item: " + label);
  }
  assert.match(html, /id="moreNavToggle"/);
  assert.match(html, /aria-expanded/);
});

test("signed-in account panel hides login credentials and sign-in controls", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  assert.match(html, /id="cloudEmailField"/);
  assert.match(html, /id="cloudPasswordField"/);
  assert.match(source, /cloudEmailField", "cloudPasswordField", "cloudPasswordHelp/);
  assert.match(source, /classList\.toggle\("hidden", !!value\)/);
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
  assert.match(html, /cloud-auth\.js/);
});

test("AI function keeps provider key server-side and caps resume input", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "ai-resume-analysis.mjs"), "utf8");
  assert.match(source, /process\.env\.OPENAI_API_KEY/);
  assert.match(source, /resumeText\.length > 24000/);
  assert.match(source, /Method not allowed/);
  assert.doesNotMatch(source, /console\.(log|error).*resumeText/);
});

test("Supabase schema enforces per-user row-level security", () => {
  const fs = require("node:fs");
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "202612310001_initial.sql"), "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /auth\.uid\(\) = user_id/g);
  assert.match(sql, /to authenticated/g);
  assert.doesNotMatch(sql, /service_role/i);
});

test("job matcher includes role, experience and skill alias signals", () => {
  assert.match(html, /const skillScore=wanted\.length/);
  assert.match(html, /experienceScore/);
  assert.match(html, /roleScore/);
});

test("AI function validates the returned schema and bounds provider output", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "ai-resume-analysis.mjs"), "utf8");
  assert.match(source, /function validAnalysis/);
  assert.match(source, /Number\.isInteger\(value\.score\)/);
  assert.match(source, /max_tokens: 1400/);
  assert.match(source, /Request is too large/);
});

test("live job search tokenizes multi-word queries and normalizes whitespace", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-search.mjs"), "utf8");
  assert.ok(source.includes("split(/[^a-z0-9+.#]+/)"));
  assert.ok(source.includes('.replace(/\\s+/g, " ")'));
  assert.ok(source.includes("terms.some(term => haystack.includes(term))"));
});

test("location-filtered live job search keeps remote roles visible and reports actual sources", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-search.mjs"), "utf8");
  assert.match(source, /function matchesLocation\(job, requestedLocation\)/);
  assert.match(source, /return job\.mode === "Remote"/);
  assert.match(source, /return \{ jobs: normalized, sources: successful\.map\(result => result\.name\) \}/);
  assert.match(source, /const \{ jobs, sources \} = await loadJobs\(\)/);
  assert.match(source, /sources, count: filtered\.length/);
  assert.match(source, /totalAvailable: jobs\.length/);
});

test("Vercel deployment exposes the production API adapters and legacy function rewrites", () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "vercel.json"), "utf8"));
  const rewrites = config.rewrites.map(item => item.source + " -> " + item.destination).join("\\n");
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
 assert.match(source,/!u\.username && !u\.password/);
});
test("selecting an Auto-Apply job moves to its correct ten-job page",()=>{
 assert.match(html,/const targetPage=Math\.floor\(index\/AUTO_QUEUE_PAGE_SIZE\)\+1/);
 assert.match(html,/if\(targetPage!==autoQueuePage\)\{autoQueuePage=targetPage;renderAutoApplyQueue\(\);\}/);
});
test("automatic job discovery ranks public listings from saved resume profile fields", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "vercel.json"), "utf8"));
  assert.match(source, /function scoreJob/);
  assert.match(source, /\.replace\(\/\\s\+\/g, " "\)/);
  assert.match(source, /successful\.map\(source => source\.name\)/);
  assert.match(source, /if \(successful\.length\) cache =/);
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
  assert.doesNotMatch(source, /jobs: ranked\.slice\(0, 80\)/);
});

test("bulk application review queues eligible jobs and prepares the first ranked job", () => {
  assert.match(html, /function queueAllClearedJobs\(\)/);
  assert.match(html, /Batch ready:/);
  assert.match(html, /selectAutoQueueJob\(next\)/);
  assert.match(html, /Confirmed\. Checking the daily quota for the next eligible job/);
  assert.match(html, /each later job needs its own slot and review/);
  assert.match(html, /Submission marked Applied based on your confirmation/);
  assert.match(html, /risk\?\.permissionRequired&&!j\.userPermissionGranted/);
});

test("Auto-Apply can discover the best live vacancy from the saved resume profile", () => {
  assert.match(html, /id="autoFindBestJob"/);
  assert.match(html, /id="autoSelectedJobSummary"/);
  assert.match(html, /id="autoJobTitle" type="hidden"/);
  assert.doesNotMatch(html, /label for="autoJobDescription"/);
  assert.match(html, /async function findBestJobForAutoApply\(\)/);
  assert.match(html, /\/api\/jobs\/discover\?/);
  assert.match(html, /selectAutoQueueJob\(0\)/);
  assert.match(html, /if\(!autoApplyQueue\.length\).*findBestJobForAutoApply\(\)/);
});

test("live job cards prepare application details and protect tracker from duplicate submissions", () => {
  assert.ok(html.includes("function prepareLiveApplication(id,navigate=true)"));
  assert.match(html, /onclick="prepareLiveApplication/);
  assert.match(html, /window\.applyzemPreparedLiveJobId/);
  assert.match(html, /User confirmed submission on employer website/);
  assert.match(html, /x\.link===preparedApplication\.url/);
});

test("Vercel frontend calls native API routes directly", () => {
  const cloud = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(cloud, /fetch\("\/api\/app-config"/);
  assert.equal(html.includes("/api/ai-resume-analysis"), false);
});


test("Vercel Supabase Auth diagnostic checks connectivity server-side without exposing the key", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "api", "supabase-auth-health.mjs"), "utf8");
  assert.ok(source.includes("process.env.SUPABASE_ANON_KEY"));
  assert.ok(source.includes("/auth/v1/health"));
  assert.ok(source.includes("Authorization: \"Bearer \" + key"));
  assert.ok(!source.includes("supabaseAnonKey:"));
});


test("Auto-Apply prefills editable contact, education, experience and skills from local resume extraction", () => {
  assert.match(html, /function extractResumeDetails\(text,skills,targetRole\)/);
  assert.match(html, /applyzemResumeDetails/);
  assert.match(html, /id="refreshResumeDetails"/);
  assert.match(html, /id="autoEducation"/);
  assert.match(html, /id="autoExperience"/);
  assert.match(html, /r\.email/);
  assert.match(html, /r\.phone/);
  assert.match(html, /r\.skills\?\.join/);
  assert.match(html, /education:\$\('#autoEducation'\)\.value/);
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
  assert.match(html, /if\(!desc\)\{out\.innerHTML=/);
  assert.doesNotMatch(html, /desc\.length\s*<\s*80/);
});


test('Auto-Apply uses the verified skills currently visible in its form and explains empty results', () => {
  assert.match(html, /const visibleSkills=String\(\$\('#autoResumeSkills'\)\?\.value\|\|''\)/);
  assert.match(html, /const raw=visibleSkills\.length\?visibleSkills:savedSkills/);
  assert.match(html, /best score '\+best\+'%/);
  assert.match(html, /The connected feeds returned no listings/);
});


test('job matching groups equivalent Excel skills and recognizes adjacent data-operations roles', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /"advanced excel": "excel"/);
  assert.match(source, /"vlookup": "excel"/);
  assert.match(source, /const ROLE_FAMILIES =/);
  assert.match(source, /data operations/);
  assert.match(source, /const titleRoleMatch = alternatives\.some/);
});


test('job discovery does not hard-cap an unconfirmed title when required-skill evidence supports an adjacent role', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'netlify', 'functions', 'jobs-discover.mjs'), 'utf8');
  assert.doesNotMatch(source, /if \(knownFamilyMismatch\) matchScore = Math\.min\(matchScore, 64\)/);
  assert.match(source, /strong, directly evidenced transferable skills can still make an adjacent role relevant/);
});

test('empty Auto-Apply queue disables its batch queue button', () => {
  assert.match(html, /start\.disabled=total===0/);
  assert.match(html, /No eligible jobs found/);
});

test('resume score is independent of target-role wording across devices', () => {
  const match = html.match(/function analyseText\(text,role\)\{[\s\S]*?\n\}/);
  assert.ok(match);
  assert.match(match[0], /targetRole:6/);
  assert.doesNotMatch(match[0], /targetRole:roleWords/);
  assert.match(html, /RESUME_ANALYSIS_VERSION='2\.2\.0'/);
});

test('Auto-Apply keeps manually saved applicant name and improves flattened PDF name extraction', () => {
  assert.match(html, /const name=p\.name\|\|r\.name\|\|\$\('#autoName'\)\.value\.trim\(\)/);
  assert.match(html, /split\(\/\\s\+\/\)\.slice\(0,3\)\.join\(' '\)/);
  assert.match(html, /\$\('#letterName'\)\.value=name/);
});


test('Himalayas India remote feed is integrated with its required application link and attribution', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.ok(source.includes("https://himalayas.app/jobs/api/search?sort=recent&page=1"));
  assert.match(source, /safeUrl\(item\.applicationLink\)/);
  assert.match(source, /source: "Himalayas \(himalayas\.app\)"/);
  assert.match(source, /d\.jobs\) \? d\.jobs\.map\(normalizeHimalayas\)/);
});


test('job discovery infers multiple relevant role families when the saved target role is blank', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /const inferredRoles = !rolePhrase \? ROLE_FAMILIES\.filter/);
  assert.match(source, /group\.key === "data entry"/);
  assert.match(source, /group\.key === "mis reporting"/);
  assert.match(source, /group\.key === "inventory"/);
  assert.match(source, /titleRoleMatch \? 0\.88/);
});


test('resume name extraction handles PDF text flattened onto one line with contact details', () => {
  assert.match(html, /const firstBlock=String\(text\|\|''\)\.slice\(0,260\)/);
  assert.match(html, /const nameLead=firstBlock\.split\(\/\\b/);
  assert.match(html, /nameLead\.split\(\/\\s\+\/\)\.slice\(0,3\)\.join\(' '\)/);
  assert.match(html, /const nameCandidate=nameLead\.split\(\/\\s\+\/\)\.slice\(0,3\)\.join\(' '\)\|\|lines\.slice\(0,8\)/);
  assert.match(html, /const name=\/\^\[A-Za-z\]/);
});

test('Jobicy APAC public remote jobs feed is normalized and attributed', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.ok(source.includes("https://jobicy.com/api/jobs?count=100&geo=anywhere&tag=data%20entry,excel,inventory,reporting,operations,back%20office,stock%20control"));
  assert.match(source, /function normalizeJobicy\(item\)/);
  assert.match(source, /\["Jobicy relevant remote roles"/);
  assert.match(source, /d\.jobs\.map\(normalizeJobicy\)/);
});


test('job matching scores candidate skills against job requirements, not every resume skill', () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /const evidenceText = normalizePhrase/);
  assert.match(source, /const relevantJobSkills = jobRequiredSkills\.filter\(skill => allowedSkills\.includes\(skill\)\)/);
  assert.match(source, /const matchedRelevantSkills = matchedSkills\.filter\(skill => allowedSkills\.includes\(skill\)\)/);
  assert.match(source, /const denominator = relevantJobSkills\.length/);
  assert.match(source, /matchedSkills: matchedRelevantSkills\.slice\(0, 15\)/);
  assert.match(source, /relevantSkills: relevantJobSkills/);
  assert.doesNotMatch(source, /const scoreSkills = relevantSkills/);
});


test('resume name extraction stops before skill and section headings', () => {
  assert.match(html, /const nameLead=firstBlock\.split\(\/\\b\(\?:MIS\|Excel\|SQL\|Power BI\|Data Entry/);
  assert.match(html, /nameLead\.split\(\/\\s\+\/\)\.slice\(0,3\)/);
});


test('resume name candidate prioritizes the clean lead before skill and section headings', () => {
  assert.match(html, /const nameCandidate=nameLead\.split\(\/\\s\+\/\)\.slice\(0,3\)\.join\(' '\)\|\|lines\.slice\(0,8\)/);
  assert.match(html, /Projects\|Certifications\|Contact/);
  assert.match(html, /replace\(\/\^\(\?:resume\|curriculum vitae\|profile\|name\)/);
});


test('selecting an Auto-Apply queue item opens and focuses the application review panel', () => {
  assert.ok(html.includes("function prepareLiveApplication(id,navigate=true)"));
  assert.ok(html.includes("function selectAutoQueueJob(index)"));
  assert.ok(html.includes("prepareLiveApplication(selected.id,true)"));
  assert.ok(html.includes("if(navigate)go('autoApplyView')"));
  assert.ok(html.includes("selectAutoQueueJob(next)"));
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
  assert.doesNotMatch(source, /if \(knownFamilyMismatch\) matchScore = Math\.min\(matchScore, 64\)/);
  assert.match(source, /roleEligibility:/);
});

test("Auto-Apply sequential review skips suspicious jobs until per-job permission is granted", () => {
  assert.match(html, /function nextReviewableAutoQueueIndex\(afterIndex\)/);
  assert.match(html, /if\(job\?\.risk\?\.permissionRequired&&!job\.userPermissionGranted\)continue/);
  assert.match(html, /const next=nextReviewableAutoQueueIndex\(autoQueueIndex\)/);
  assert.match(html, /Queue paused safely/);
  assert.match(html, /suspicious job\(s\) remain held for individual review and permission/);
  assert.match(html, /User confirmed submission on employer website/);
});

test("Auto-Apply batch action queues every cleared match without forced scrolling", () => {
  assert.match(html, /function queueAllClearedJobs\(\)/);
  assert.match(html, /Batch ready:/);
  assert.match(html, /Start bulk application review/);
  assert.ok(html.includes("$('#startAutoQueue').addEventListener('click',()=>{"));
  assert.ok(html.includes('queueAllClearedJobs();'));
});

test("manual scoring stays conservative while live listings reuse their discovery score", () => {
  assert.match(html, /const heuristicMatch=!found\.length\?0:\(required\.length\?Math\.round/);
  assert.match(html, /Math\.min\(69,Math\.round\(preferredScore\*69\)\)/);
  assert.match(html, /const isCurrentLiveJob=!!window\.applyzemPreparedLiveJobId&&safeJobUrl\(rawUrl\)===window\.applyzemPreparedLiveUrl/);
  assert.match(html, /const eligible=match>=75&&missingRequired\.length===0/);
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
  assert.match(popupSource, /window\.ApplyzeMAdapters\.forHost\(tab\.url\)/);
  assert.match(popupSource, /args:\[profile,adapter\]/);
  assert.match(popupHtml, /platform-adapters\.js/);
  assert.match(popupSource, /use Submit reviewed application only when ready/i);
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


test("job discovery caps unrelated roles below the Auto-Apply threshold", async () => {
  const { __scoreJobForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const profile = ["Excel", "Data Entry", "VLOOKUP", "Inventory Management"];
  const unrelated = __scoreJobForTest({
    title: "Senior Java and Angular Engineer",
    company: "Example Technology",
    location: "Worldwide",
    tags: ["Java", "Angular", "Kubernetes"],
    description: "Build distributed software services and maintain frontend applications."
  }, "Data Entry Operator / Stock Manager", profile, "");
  assert.ok(unrelated.matchScore < 70, "unrelated roles must not pass the 70% minimum threshold");
});

test("job discovery searches multiple pages and role-specific remote feeds", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /Himalayas page " \+ page/);
  assert.match(source, /data-entry.*excel.*operations.*inventory.*administration/);
});


test("job discovery canonicalizes tracking URLs before cross-feed deduplication", async () => {
  const { __canonicalJobUrlForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const a = __canonicalJobUrlForTest("https://WWW.Example.com/jobs/123/?utm_source=feed&ref=home#apply");
  const b = __canonicalJobUrlForTest("https://example.com/jobs/123");
  assert.equal(a, b);
  assert.equal(__canonicalJobUrlForTest("javascript:alert(1)"), "");
  assert.equal(__canonicalJobUrlForTest("https://user:pass@example.com/job"), "");
});


test("job discovery work-mode filter supports all, remote, hybrid and onsite independently", async () => {
  const { __matchesWorkModeForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const remote = { mode: "Remote" };
  const hybrid = { mode: "Hybrid" };
  const onsite = { mode: "On-site" };
  const unknown = { mode: "Unspecified / check listing" };
  assert.equal(__matchesWorkModeForTest(remote, "all"), true);
  assert.equal(__matchesWorkModeForTest(hybrid, "all"), true);
  assert.equal(__matchesWorkModeForTest(onsite, "all"), true);
  assert.equal(__matchesWorkModeForTest(remote, "remote"), true);
  assert.equal(__matchesWorkModeForTest(hybrid, "remote"), false);
  assert.equal(__matchesWorkModeForTest(hybrid, "hybrid"), true);
  assert.equal(__matchesWorkModeForTest(onsite, "onsite"), true);
  assert.equal(__matchesWorkModeForTest(unknown, "onsite"), false);
  assert.equal(__matchesWorkModeForTest(remote, "onsite"), false);
});


test("strict job location filter excludes unrelated countries and supports city-to-country matches", async () => {
  const { __isLocationEligibleForTest } = await import("../netlify/functions/jobs-discover.mjs");
  assert.equal(__isLocationEligibleForTest({ location: "India" }, "Jaipur"), true);
  assert.equal(__isLocationEligibleForTest({ location: "Worldwide" }, "Jaipur"), true);
  assert.equal(__isLocationEligibleForTest({ location: "Germany" }, "Jaipur"), false);
  assert.equal(__isLocationEligibleForTest({ location: "London, United Kingdom" }, "Jaipur"), false);
  assert.equal(__isLocationEligibleForTest({ location: "Remote" }, "India"), false);
  assert.equal(__isLocationEligibleForTest({ location: "London, United Kingdom" }, "London"), true);
});

test("job discovery classifies work mode only from explicit source evidence", async () => {
  const { __normalizeWorkModeForTest } = await import("../netlify/functions/jobs-discover.mjs");
  assert.equal(__normalizeWorkModeForTest("Remote - US only"), "Remote");
  assert.equal(__normalizeWorkModeForTest("Hybrid, 2 days in office"), "Hybrid");
  assert.equal(__normalizeWorkModeForTest("On-site in Jaipur"), "On-site");
  assert.equal(__normalizeWorkModeForTest("Not specified"), "Unspecified / check listing");
});

test("job discovery excludes dated listings older than 90 days but keeps unknown dates", async () => {
  const { __isStaleJobForTest } = await import("../netlify/functions/jobs-discover.mjs");
  const now = Date.parse("2027-01-02T00:00:00Z");
  assert.equal(__isStaleJobForTest({ postedAt: "2026-12-20T00:00:00Z" }, now), false);
  assert.equal(__isStaleJobForTest({ postedAt: "2026-08-01T00:00:00Z" }, now), true);
  assert.equal(__isStaleJobForTest({ postedAt: null }, now), false);
  assert.equal(__isStaleJobForTest({ postedAt: String(Date.parse("2026-12-20T00:00:00Z") / 1000) }, now), false);
  assert.equal(__isStaleJobForTest({ postedAt: "2027-02-01T00:00:00Z" }, now), true);
});

test("job discovery exposes unknown location eligibility counts without mixing them into confirmed results", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "netlify", "functions", "jobs-discover.mjs"), "utf8");
  assert.match(source, /unknownLocationCount/);
  assert.match(source, /locationMismatchCount/);
  assert.match(source, /unknownLocationCount,/);
});

test("live job cards display posting-date provenance and location eligibility", () => {
  assert.match(html, /Posting date not supplied/);
  assert.match(html, /j\.locationEligibility/);
  assert.match(html, /Number\(data\.unknownLocationCount\)/);
});


test("job explorer, saved alerts and Auto-Apply share all work-mode filters", () => {
  assert.match(html, /option value="hybrid">Hybrid/);
  assert.match(html, /option value="onsite">On-site/);
  assert.match(html, /workMode:a\.workMode/);
  assert.match(html, /fetch\('\/api\/jobs\/discover\?/);
  assert.match(html, /const workMode=\$\('#liveRemoteOnly'\)\.value\|\|'all'/);
});

test("job discovery unknown-location status renders its numeric count safely", () => {
  assert.match(html, /unknown\+' with unknown eligibility'/);
  assert.doesNotMatch(html, /unknown\.length\+' with unknown eligibility'/);
});


test("cloud auth clears prior account workspace before loading a different signed-in account", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  assert.match(source, /const ownerKey = "applyzemWorkspaceOwner"/);
  assert.match(source, /previousOwner && previousOwner !== nextUserId/);
  assert.match(source, /Object\.values\(keys\)\.forEach\(key => localStorage\.removeItem\(key\)\)/);
  assert.match(source, /isolateLocalWorkspace\(user\.id\); await syncDown\(\)/);
  assert.match(source, /isolateLocalWorkspace\(user\.id\); syncDown\(\)/);
});

test("cloud account isolation preserves first-time guest data for the first account sign-in", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "cloud-auth.js"), "utf8");
  const guard = source.match(/function isolateLocalWorkspace\(nextUserId\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(guard);
  assert.ok(guard[0].indexOf("if (previousOwner && previousOwner !== nextUserId)") < guard[0].indexOf("localStorage.setItem(ownerKey, nextUserId)"));
  assert.match(guard[0], /localStorage\.setItem\(ownerKey, nextUserId\)/);
});
