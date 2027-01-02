"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const adapterSource = fs.readFileSync(path.join(root, "extension", "platform-adapters.js"), "utf8");
const popupSource = fs.readFileSync(path.join(root, "extension", "popup.js"), "utf8");
const popupHtml = fs.readFileSync(path.join(root, "extension", "popup.html"), "utf8");

function loadAdapters() {
  const context = vm.createContext({ URL });
  vm.runInContext(adapterSource, context, { filename: "platform-adapters.js" });
  return context.ApplyzeMAdapters;
}

test("extension detects supported ATS and job-board hosts including subdomains", () => {
  const adapters = loadAdapters();
  assert.equal(adapters.forHost("https://boards.greenhouse.io/acme/jobs/1").id, "greenhouse");
  assert.equal(adapters.forHost("https://jobs.eu.lever.co/acme/123").id, "lever");
  assert.equal(adapters.forHost("https://jobs.ashbyhq.com/acme/123").id, "ashby");
  assert.equal(adapters.forHost("https://acme.wd5.myworkdayjobs.com/jobs").id, "workday");
  assert.equal(adapters.forHost("https://www.naukri.com/job-listings/1").id, "naukri");
  assert.equal(adapters.forHost("https://example.org/careers").id, "direct");
});

test("ATS adapters do not claim public candidate submission APIs", () => {
  const adapters = loadAdapters();
  for (const item of adapters.capabilities) {
    assert.equal(item.candidateSubmissionApi, false, item.id);
    assert.ok(["manual-review", "user-confirmed-browser"].includes(item.submissionMode));
  }
});

test("form preparation fills only blank visible editable fields and never submits", () => {
  const start = popupSource.indexOf("async function prepareForm()");
  const end = popupSource.indexOf("async function submitReviewedApplication()", start);
  assert.ok(start >= 0 && end > start, "prepareForm function should exist");
  const prepare = popupSource.slice(start, end);
  assert.match(prepare, /!el\.disabled&&!el\.readOnly&&el\.getClientRects\(\)\.length&&el\.type!==\"password\"&&!el\.value\.trim\(\)/);
  assert.doesNotMatch(prepare, /requestSubmit\s*\(|\.submit\s*\(|submitReviewedApplication\s*\(/);
  assert.match(prepare, /el\.dispatchEvent\(new Event\(\"input\"/);
  assert.match(prepare, /requiredMissing/);
  assert.match(prepare, /fileFields/);
});


test("extension validates ordinary email addresses and splits multi-part names on whitespace", () => {
  assert.ok(popupSource.includes(String.raw`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`));
  assert.ok(popupSource.includes(String.raw`fullName.split(/\s+/)`));
});

test("required checkboxes and radio groups are validated correctly before submission", () => {
  assert.match(popupSource, /if\(el\.type===\"checkbox\"\)return !el\.checked/);
  assert.match(popupSource, /group\.some\(item=>item\.checked\)/);
  assert.match(popupSource, /requiredControls/);
  assert.match(popupSource, /label\.startsWith\(term\+\" \"\)/);
});

test("employer submission requires a separate confirmation and native form validation", () => {
  const start = popupSource.indexOf("async function submitReviewedApplication()");
  const end = popupSource.indexOf('$(\"save\")', start);
  assert.ok(start >= 0 && end > start, "submitReviewedApplication function should exist");
  const submit = popupSource.slice(start, end);
  assert.match(submit, /confirm\(/);
  assert.match(submit, /form\.requestSubmit\(submit\)/);
  assert.match(submit, /checkValidity\(\)/);
  assert.match(submit, /CAPTCHA or security check/);
  assert.match(submit, /required field\(s\) are incomplete/);
});
test("extension queue rejects unsafe application URLs and deduplicates tracking variants", async () => {
  const backgroundSource = fs.readFileSync(path.join(root, "extension", "background.js"), "utf8");
  let messageListener;
  let stored = { applyzemExtensionQueue: [] };
  const context = vm.createContext({
    URL, Date, crypto: { randomUUID: () => "test-job-id" },
    chrome: {
      runtime: {
        onInstalled: { addListener() {} },
        onMessage: { addListener(fn) { messageListener = fn; } }
      },
      storage: { local: {
        async get() { return stored; },
        async set(value) { stored = { ...stored, ...value }; }
      }}
    }
  });
  vm.runInContext(backgroundSource, context, { filename: "background.js" });
  const send = message => new Promise(resolve => {
    messageListener(message, {}, resolve);
  });
  const bad = await send({ type: "APPLYZEM_SAVE_JOB", job: {
    url: "https://example.com/jobs/1", applyUrl: "javascript:alert(1)"
  }});
  assert.equal(bad.ok, false);
  assert.match(bad.error, /Only standard HTTP or HTTPS/);
  const first = await send({ type: "APPLYZEM_SAVE_JOB", job: {
    url: "https://www.example.com/jobs/1/?utm_source=newsletter&ref=homepage#apply",
    applyUrl: "https://careers.example.com/apply/1",
    title: "Analyst"
  }});
  assert.equal(first.ok, true);
  const duplicate = await send({ type: "APPLYZEM_SAVE_JOB", job: {
    url: "https://example.com/jobs/1?ref=another&utm_campaign=spring",
    title: "Analyst"
  }});
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error, /already in your queue/);
  assert.equal(stored.applyzemExtensionQueue.length, 1);
  assert.equal(stored.applyzemExtensionQueue[0].applyUrl, "https://careers.example.com/apply/1");
  const concurrent = await Promise.all([
    send({ type: "APPLYZEM_SAVE_JOB", job: { url: "https://example.com/jobs/2?utm_source=a", title: "Coordinator" } }),
    send({ type: "APPLYZEM_SAVE_JOB", job: { url: "https://www.example.com/jobs/2?utm_source=b", title: "Coordinator" } })
  ]);
  assert.equal(concurrent.filter(item => item.ok).length, 1);
  assert.equal(stored.applyzemExtensionQueue.length, 2);
});
test("extension refuses ambiguous pages with multiple visible submit forms", () => {
  const start = popupSource.indexOf("async function submitReviewedApplication()");
  const end = popupSource.indexOf('$(\"save\")', start);
  const submit = popupSource.slice(start, end);
  assert.match(submit, /candidateForms\.length!==1/);
  assert.match(submit, /will not guess which form is the application/);
  assert.match(submit, /item\.name\|\|item\.id/);
});
test("extension loads ATS adapters before popup logic and uses least-privilege permissions", () => {
  const adapterTag = popupHtml.indexOf('<script src="platform-adapters.js">');
  const popupTag = popupHtml.indexOf('<script src="popup.js">');
  assert.ok(adapterTag >= 0 && popupTag > adapterTag);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "extension", "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions.sort(), ["activeTab", "scripting", "storage"]);
  assert.equal(manifest.host_permissions, undefined);
});
test("required radio validation includes unchecked siblings in the same form group", () => {
  assert.match(popupSource, /querySelectorAll\('input\[type="radio"\]'\)/);
  assert.match(popupSource, /item\.form===el\.form/);
  assert.match(popupSource, /group\.some\(item=>item\.checked\)/);
});

const websiteSource = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("website validates and canonicalizes extension-imported listing URLs", () => {
  assert.match(websiteSource, /function canonicalImportedJobUrl\(value\)/);
  assert.match(websiteSource, /u\.hostname\.toLowerCase\(\)\.replace\(\/\^www\\\.\/,""\)/);
  assert.match(websiteSource, /startsWith\("utm_"\)/);
  assert.match(websiteSource, /!\["https:","http:"\]\.includes\(u\.protocol\)/);
  assert.match(websiteSource, /u\.username\|\|u\.password/);
});

test("extension imports are staged for review and never silently added or submitted", () => {
  const start = websiteSource.indexOf("function canonicalImportedJobUrl(value)");
  const end = websiteSource.indexOf("</script>", start);
  assert.ok(start >= 0 && end > start, "extension import integration should exist");
  const block = websiteSource.slice(start, end);
  assert.match(block, /status:"Saved for review"/);
  assert.match(websiteSource, /Add to Saved Jobs/);
  assert.match(block, /function saveImportedExtensionJob\(id\)/);
  assert.match(block, /applications\.push\(\{id:trackerId/);
  assert.doesNotMatch(block, /requestSubmit\s*\(|\.submit\s*\(/);
  assert.match(block, /Nothing was submitted/);
});

test("extension import rejects oversized or malformed exports and limits retained listings", () => {
  assert.match(websiteSource, /file\.size>2\*1024\*1024/);
  assert.match(websiteSource, /data\.schemaVersion!==1/);
  assert.match(websiteSource, /data\.jobs\.length>500/);
  assert.match(websiteSource, /current\.slice\(-500\)/);
});

test("adding an imported listing requires an explicit per-job action and refreshes tracker views", () => {
  const start = websiteSource.indexOf("function saveImportedExtensionJob(id)");
  const end = websiteSource.indexOf('const extensionQueueFile=', start);
  assert.ok(start >= 0 && end > start);
  const block = websiteSource.slice(start, end);
  assert.match(block, /applications\.push/);
  assert.match(block, /store\(applications\)/);
  assert.match(block, /renderTracker\(\)/);
  assert.match(block, /renderDashboard\(\)/);
});


test("Phase 9 tracker supports search, status filtering and deterministic sorting", () => {
  assert.match(websiteSource, /id="trackerQuery"/);
  assert.match(websiteSource, /id="trackerStatus"/);
  assert.match(websiteSource, /id="trackerSort"/);
  assert.match(websiteSource, /function renderTracker\(\)/);
  assert.match(websiteSource, /filtered\.sort\(/);
  assert.match(websiteSource, /Showing '\+filtered\.length\+' of '\+all\.length/);
  assert.match(websiteSource, /trackerQuery.*addEventListener\('input',renderTracker\)/);
});

test("Phase 9 tracker validates status changes and confirms removals", () => {
  assert.match(websiteSource, /const allowed=\['Saved','Applied','Interview','Offer','Rejected'\];if\(!allowed\.includes\(status\)\)return/);
  assert.match(websiteSource, /confirm\('Remove this role from your tracker\?'\)/);
  assert.match(websiteSource, /renderTracker\(\);renderDashboard\(\)/);
});

test("Phase 9 manual tracker entries validate URLs and prevent duplicates", () => {
  assert.match(websiteSource, /Enter a valid HTTP or HTTPS job URL/);
  assert.match(websiteSource, /This role is already in your tracker/);
  assert.match(websiteSource, /canonical=link\?safeJobUrl\(link\):''/);
});


test("Phase 9 tracker actions use data attributes and listeners, not inline JavaScript handlers", () => {
  const start = websiteSource.indexOf("function renderTracker()");
  const end = websiteSource.indexOf("\nfunction applySavedJob", start);
  const block = websiteSource.slice(start, end);
  assert.match(block, /data-tracker-status-key/);
  assert.match(block, /data-tracker-apply-key/);
  assert.match(block, /data-tracker-remove-key/);
  assert.match(block, /addEventListener\('click'/);
  assert.doesNotMatch(block, /onchange=|onclick=/);
});

test("Phase 9 tracker sorts mixed ISO and Indian date formats chronologically", () => {
  assert.match(websiteSource, /function trackerDateValue\(value\)/);
  assert.match(websiteSource, /Date\.UTC\(Number\(match\[3\]\),Number\(match\[2\]\)-1,Number\(match\[1\]\)\)/);
  assert.match(websiteSource, /trackerDateValue\(a\.date\)-trackerDateValue\(b\.date\)/);
  assert.match(websiteSource, /trackerDateValue\(b\.date\)-trackerDateValue\(a\.date\)/);
});


test("Phase 10 dashboard includes all application outcomes and uses chronological recent activity", () => {
  const start = websiteSource.indexOf("function renderDashboard()");
  const end = websiteSource.indexOf("\nfunction trackerDateValue", start);
  const block = websiteSource.slice(start, end);
  for (const status of ["Saved", "Applied", "Interview", "Offer", "Rejected"]) {
    assert.match(block, new RegExp("counts\\." + status));
  }
  assert.match(block, /trackerDateValue\(y\.date\)-trackerDateValue\(x\.date\)/);
  assert.match(block, /data-dashboard-profile/);
  assert.match(block, /Create a job alert/);
});

test("Phase 10 dashboard profile action is wired without inline event handlers", () => {
  const start = websiteSource.indexOf("function renderDashboard()");
  const end = websiteSource.indexOf("\nfunction trackerDateValue", start);
  const block = websiteSource.slice(start, end);
  assert.match(block, /querySelector\('\[data-dashboard-profile\]'\)/);
  assert.match(block, /addEventListener\('click'/);
  assert.doesNotMatch(block, /onclick=/);
});


test("Phase 10 deleting a saved alert clears its seen-job history and refreshes dashboard", () => {
  const start = websiteSource.indexOf("function renderSavedAlert()");
  const end = websiteSource.indexOf("\nfunction showAlertMatches", start);
  const block = websiteSource.slice(start, end);
  assert.match(block, /localStorage\.removeItem\('applyzemJobAlert'\)/);
  assert.match(block, /localStorage\.removeItem\('applyzemAlertSeen'\)/);
  assert.match(block, /renderSavedAlert\(\);renderDashboard\(\)/);
  assert.match(block, /clearInterval\(alertTimer\)/);
});


test("Phase 10 job alerts restore their timer on page load and prevent overlapping checks", () => {
  const website = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(website, /let alertCheckInFlight=null/);
  assert.match(website, /if\(alertCheckInFlight\)return alertCheckInFlight/);
  assert.match(website, /renderSavedAlert\(\);startAlertTimer\(\);/);
  assert.match(website, /Array\.isArray\(rawKnown\)\?rawKnown\.filter/);
});

test("Phase 10 switching cloud accounts clears local alert notification history", () => {
  const cloud = fs.readFileSync(path.join(root, "cloud-auth.js"), "utf8");
  assert.match(cloud, /if \(previousOwner && previousOwner !== nextUserId\)/);
  assert.match(cloud, /localStorage\.removeItem\("applyzemAlertSeen"\)/);
});


test("Phase 11 subscription schema protects user entitlements with read-only RLS", () => {
  const migration = fs.readFileSync(path.join(root, "supabase/migrations/202701020001_subscriptions.sql"), "utf8");
  assert.match(migration, /user_id uuid primary key references auth\.users\(id\) on delete cascade/);
  assert.match(migration, /plan in \('free', 'premium', 'full'\)/);
  assert.match(migration, /current_period_start is not null[\s\S]*current_period_end is not null/);
  assert.match(migration, /status in \('active', 'pending', 'cancelled', 'expired', 'refunded'\)/);
  assert.match(migration, /alter table public\.user_subscriptions enable row level security/);
  assert.match(migration, /using \(auth\.uid\(\) = user_id\)/);
  assert.match(migration, /revoke all on table public\.user_subscriptions from anon, authenticated/);
  assert.match(migration, /grant select on table public\.user_subscriptions to authenticated/);
  assert.match(migration, /grant select, insert, update, delete on table public\.user_subscriptions to service_role/);
  assert.match(migration, /subscription_payment_events/);
  assert.match(migration, /primary key \(provider, provider_event_id\)/);
});

test("Phase 11 paid checkout stays locked until verified payment integration exists", () => {
  const website = websiteSource;
  assert.match(website, /Plan checkout is not active yet/);
  assert.match(website, /Secure checkout and server-verified subscription activation must be connected/);
  assert.match(website, /coming soon/);
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert.match(readme, /Paid checkout is not active/);
  assert.match(readme, /must never unlock paid capacity/);
});


test("Phase 11 quota endpoint fails closed when secure server credentials are absent", async () => {
  const previous = {
    url: process.env.SUPABASE_URL,
    anon: process.env.SUPABASE_ANON_KEY,
    service: process.env.SUPABASE_SERVICE_ROLE_KEY
  };
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const { default: handler } = await import("../netlify/functions/auto-apply-quota.mjs");
    const response = await handler(new Request("https://example.test/api/auto-apply-quota", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId: "job-1" }) }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.includes("not configured"), true);
  } finally {
    if (previous.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previous.url;
    if (previous.anon === undefined) delete process.env.SUPABASE_ANON_KEY; else process.env.SUPABASE_ANON_KEY = previous.anon;
    if (previous.service === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = previous.service;
  }
});

test("Phase 11 quota endpoint verifies Supabase identity and reserves quota server-side", async () => {
  const previous = {
    url: process.env.SUPABASE_URL,
    anon: process.env.SUPABASE_ANON_KEY,
    service: process.env.SUPABASE_SERVICE_ROLE_KEY,
    fetch: global.fetch
  };
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-only-test-key";
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/auth/v1/user")) {
      assert.equal(options.headers.Authorization, "Bearer valid-user-token");
      return new Response(JSON.stringify({ id: "user-123" }), { status: 200 });
    }
    assert.equal(String(url).endsWith("/rest/v1/rpc/consume_auto_apply_quota"), true);
    assert.equal(options.headers.apikey, "server-only-test-key");
    assert.deepEqual(JSON.parse(options.body), { p_user_id: "user-123", p_job_id: "job-1" });
    return new Response(JSON.stringify([{ allowed: true, plan: "premium", jobs_used: 2, daily_limit: 3, reason: "reserved" }]), { status: 200 });
  };
  try {
    const { default: handler } = await import("../netlify/functions/auto-apply-quota.mjs");
    const response = await handler(new Request("https://example.test/api/auto-apply-quota", {
      method: "POST",
      headers: { authorization: "Bearer valid-user-token", "content-type": "application/json" },
      body: JSON.stringify({ jobId: "job-1" })
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { allowed: true, plan: "premium", jobsUsed: 2, dailyLimit: 3, reason: "reserved" });
    assert.equal(calls.length, 2);
  } finally {
    if (previous.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previous.url;
    if (previous.anon === undefined) delete process.env.SUPABASE_ANON_KEY; else process.env.SUPABASE_ANON_KEY = previous.anon;
    if (previous.service === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = previous.service;
    global.fetch = previous.fetch;
  }
});

test("Phase 11 quota endpoint rejects invalid sessions and never trusts client user IDs", async () => {
  const previous = {
    url: process.env.SUPABASE_URL,
    anon: process.env.SUPABASE_ANON_KEY,
    service: process.env.SUPABASE_SERVICE_ROLE_KEY,
    fetch: global.fetch
  };
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-only-test-key";
  let rpcCalled = false;
  global.fetch = async url => {
    if (String(url).endsWith("/auth/v1/user")) return new Response("{}", { status: 401 });
    rpcCalled = true;
    return new Response("[]", { status: 200 });
  };
  try {
    const { default: handler } = await import("../netlify/functions/auto-apply-quota.mjs");
    const response = await handler(new Request("https://example.test/api/auto-apply-quota", {
      method: "POST",
      headers: { authorization: "Bearer expired-token", "content-type": "application/json" },
      body: JSON.stringify({ jobId: "job-1", user_id: "victim-user" })
    }));
    assert.equal(response.status, 401);
    assert.equal(rpcCalled, false);
  } finally {
    if (previous.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previous.url;
    if (previous.anon === undefined) delete process.env.SUPABASE_ANON_KEY; else process.env.SUPABASE_ANON_KEY = previous.anon;
    if (previous.service === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = previous.service;
    global.fetch = previous.fetch;
  }
});


test("Phase 11 website reserves a server-side quota slot before preparing an Auto-Apply job", () => {
  assert.match(websiteSource, /async function selectAutoQueueJob\(index\)/);
  assert.match(websiteSource, /fetch\('\/api\/auto-apply-quota'/);
  assert.match(websiteSource, /getAccessToken\(\)/);
  assert.match(websiteSource, /selected\.quotaReserved=true/);
  assert.match(websiteSource, /prepareLiveApplication\(selected\.id,true\)/);
  assert.match(websiteSource, /if\(selected\.quotaReserved\)/);
  assert.match(websiteSource, /selectAutoQueueJob\(next\)/);
  assert.doesNotMatch(websiteSource, /prepareLiveApplication\(autoApplyQueue\[next\]\.id,true\)/);
});

test("Phase 11 quota reservations are idempotent per user, UTC day and job ID", () => {
  const migration = fs.readFileSync(path.join(root, "supabase/migrations/202701020001_subscriptions.sql"), "utf8");
  assert.match(migration, /primary key \(user_id, usage_date, job_id\)/);
  assert.match(migration, /on conflict \(user_id, usage_date, job_id\) do nothing/);
  assert.match(migration, /'already_reserved'/);
  const endpoint = fs.readFileSync(path.join(root, "netlify/functions/auto-apply-quota.mjs"), "utf8");
  assert.match(endpoint, /requestBody\.jobId/);
  assert.match(endpoint, /p_job_id: jobId/);
});


test("Phase 11 quota endpoint rejects malformed requests and fails closed on RPC errors", async () => {
  const previous = {
    url: process.env.SUPABASE_URL,
    anon: process.env.SUPABASE_ANON_KEY,
    service: process.env.SUPABASE_SERVICE_ROLE_KEY,
    fetch: global.fetch
  };
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-only-test-key";
  try {
    const { default: handler } = await import("../netlify/functions/auto-apply-quota.mjs");
    const method = await handler(new Request("https://example.test/api/auto-apply-quota", { method: "GET" }));
    assert.equal(method.status, 405);
    const malformed = await handler(new Request("https://example.test/api/auto-apply-quota", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId: " " })
    }));
    assert.equal(malformed.status, 400);
    let calls = 0;
    global.fetch = async url => {
      calls++;
      if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "user-123" }), { status: 200 });
      return new Response(JSON.stringify({ message: "database unavailable" }), { status: 500 });
    };
    const unavailable = await handler(new Request("https://example.test/api/auto-apply-quota", {
      method: "POST",
      headers: { authorization: "Bearer valid-user-token", "content-type": "application/json" },
      body: JSON.stringify({ jobId: "job-1" })
    }));
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).error.includes("No application slot was reserved"), true);
    assert.equal(calls, 2);
  } finally {
    if (previous.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previous.url;
    if (previous.anon === undefined) delete process.env.SUPABASE_ANON_KEY; else process.env.SUPABASE_ANON_KEY = previous.anon;
    if (previous.service === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = previous.service;
    global.fetch = previous.fetch;
  }
});
