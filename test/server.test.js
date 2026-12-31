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
