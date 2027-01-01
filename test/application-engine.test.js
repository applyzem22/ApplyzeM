"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { detectPlatform, validateCandidate, buildApplicationPlan } = require("../application-engine");

test("detects supported job platforms and direct employer sites", () => {
  assert.equal(detectPlatform("https://www.linkedin.com/jobs/view/1"), "linkedin");
  assert.equal(detectPlatform("https://in.indeed.com/viewjob?jk=1"), "indeed");
  assert.equal(detectPlatform("https://www.naukri.com/job-listings/1"), "naukri");
  assert.equal(detectPlatform("https://www.foundit.in/srp/1"), "foundit");
  assert.equal(detectPlatform("https://careers.example.com/jobs/1"), "direct");
  assert.equal(detectPlatform("javascript:alert(1)"), "unknown");
});

test("requires verified identity fields and validates supplied contact details", () => {
  assert.deepEqual(validateCandidate({}), {
    valid: false, missing: ["fullName", "email"], invalid: []
  });
  assert.equal(validateCandidate({ fullName: "Aryan", email: "aryan@example.com" }).valid, true);
  assert.deepEqual(validateCandidate({ fullName: "Aryan", email: "bad", phone: "abc" }).invalid, ["email", "phone"]);
});

test("builds a deduplicated, thresholded batch plan without claiming applications were submitted", () => {
  const jobs = [
    { id: "a", url: "https://www.linkedin.com/jobs/view/1", matchScore: 82 },
    { id: "a-duplicate", url: "https://www.linkedin.com/jobs/view/1#apply", matchScore: 90 },
    { id: "b", url: "https://careers.example.com/job/2", matchScore: 74 },
    { id: "c", url: "https://in.indeed.com/viewjob?jk=3", matchScore: 78 }
  ];
  const plan = buildApplicationPlan(jobs, { fullName: "Aryan", email: "aryan@example.com" }, { threshold: 75 });
  assert.equal(plan.eligibleCount, 2);
  assert.deepEqual(plan.items.map(item => item.platform), ["linkedin", "indeed"]);
  assert.ok(plan.items.every(item => item.submissionEnabled === false));
  assert.ok(plan.items.every(item => item.status === "needs-platform-adapter"));
});
