"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manager = fs.readFileSync(path.join(root, "profile-resume.js"), "utf8");
const auth = fs.readFileSync(path.join(root, "cloud-auth.js"), "utf8");

test("resume manager is loaded and exposes save, import and remove controls", () => {
  assert.match(html, /profile-resume\.js/);
  for (const id of ["resumeManager", "resumeManagerSummary", "useResumeProfile", "removeResumeProfile", "resumeManagerStatus"]) {
    assert.ok(manager.includes('id="' + id + '"') || manager.includes('byId("' + id + '")'), "missing resume manager control " + id);
  }
});

test("resume analysis snapshot is account-namespaced and does not store resume file bytes or full text", () => {
  assert.match(auth, /resumeRecord:\s*"applyzemResumeRecord"/);
  assert.match(auth, /applyzem:user:/);
  assert.match(manager, /localStorage\.setItem\("applyzemResumeRecord"/);
  assert.doesNotMatch(manager, /file\.arrayBuffer\(\)|file\.text\(\)|dataUrl|base64/);
  assert.match(manager, /original file was not uploaded/);
});

test("resume details only fill empty profile fields and require user save", () => {
  assert.match(manager, /if \(input && !input\.value\.trim\(\) && d\[key\]\)/);
  assert.match(manager, /Review them and press Save profile/);
  assert.match(manager, /Nothing was overwritten/);
});

test("resume manager supports explicit deletion without clearing profile data", () => {
  assert.match(manager, /Remove the saved resume analysis snapshot/);
  assert.match(manager, /localStorage\.removeItem\("applyzemResumeRecord"\)/);
  assert.match(manager, /Your profile details were not changed/);
});

test("profile privacy notice matches account sync and local-only resume storage", () => {
  assert.match(html, /profile fields sync to your signed-in ApplyzeM account/);
  assert.match(html, /original PDF\/DOCX file is never uploaded/);
});

test("AI review is optional, consent-gated, and clearly discloses external text processing", () => {
  assert.match(html, /aiResumeConsent/);
  assert.match(html, /I agree to send my extracted resume text to the AI provider/);
  assert.match(html, /Authorization.*Bearer/);
  assert.match(html, /getAccessToken/);
  assert.match(html, /AI review score — not a guaranteed ATS score/);
  assert.match(auth, /getAccessToken: async/);
  assert.match(manager, /only sent to the AI provider if you separately consent/);
});
