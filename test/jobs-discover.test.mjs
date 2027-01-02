import test from "node:test";
import assert from "node:assert/strict";
import { __normalizeArbeitnowForTest, __normalizeJobicyForTest, __matchesWorkModeForTest, __isLocationEligibleForTest, __scoreJobForTest } from "../netlify/functions/jobs-discover.mjs";

test("Arbeitnow non-remote listings are not falsely labelled onsite", () => {
  const job = __normalizeArbeitnowForTest({
    slug: "role-1",
    url: "https://example.com/jobs/role-1",
    title: "Operations Coordinator",
    company_name: "Example Co",
    remote: false,
    location: "Jaipur, India"
  });
  assert.equal(job.mode, "Unspecified / check listing");
  assert.equal(__matchesWorkModeForTest(job, "onsite"), false);
  assert.equal(__matchesWorkModeForTest(job, "hybrid"), false);
  assert.equal(__matchesWorkModeForTest(job, "all"), true);
});

test("Arbeitnow listings explicitly marked remote remain remote", () => {
  const job = __normalizeArbeitnowForTest({
    slug: "role-2",
    url: "https://example.com/jobs/role-2",
    title: "Data Entry Specialist",
    company_name: "Example Co",
    remote: true
  });
  assert.equal(job.mode, "Remote");
  assert.equal(__matchesWorkModeForTest(job, "remote"), true);
});


test("Jobicy does not label an unspecified workplace as remote based only on employment type", () => {
  const job = __normalizeJobicyForTest({
    id: 3,
    url: "https://example.com/jobs/3",
    jobTitle: "Operations Coordinator",
    companyName: "Example Co",
    jobType: ["Full-time"],
    jobGeo: "India"
  });
  assert.equal(job.mode, "Unspecified / check listing");
  assert.equal(__matchesWorkModeForTest(job, "remote"), false);
  assert.equal(__matchesWorkModeForTest(job, "all"), true);
});

test("Jobicy explicit workplace evidence is retained", () => {
  const job = __normalizeJobicyForTest({
    id: 4,
    url: "https://example.com/jobs/4",
    jobTitle: "Data Analyst",
    companyName: "Example Co",
    workplaceType: "Hybrid"
  });
  assert.equal(job.mode, "Hybrid");
  assert.equal(__matchesWorkModeForTest(job, "hybrid"), true);
});

test("location matching uses whole phrases rather than unsafe substrings", () => {
  assert.equal(__isLocationEligibleForTest({ location: "Indianapolis, USA" }, "India"), false);
});


test("matching scores are deterministic and expose a conservative no-evidence baseline", () => {
  const job = { title: "Data Entry Operator", company: "Example Co", location: "Worldwide", tags: [], description: "Join our team and support daily office operations." };
  const first = __scoreJobForTest(job, "Data Entry Operator", ["Excel", "VLOOKUP"], "");
  const second = __scoreJobForTest(job, "Data Entry Operator", ["Excel", "VLOOKUP"], "");
  assert.deepEqual(first, second);
  assert.equal(first.matchBreakdown.skills, 25);
  assert.match(first.skillEvidence, /No explicit required-skill evidence/);
  assert.ok(first.matchScore < 75, "a title-only match must not pass the default threshold");
});

test("unrelated role families are not treated as universally compatible", () => {
  const job = { title: "Accountant", company: "Example Co", location: "Worldwide", tags: ["Excel"], description: "Requirements: bookkeeping and accounting experience." };
  const result = __scoreJobForTest(job, "Data Entry Operator", ["Excel"], "");
  assert.equal(result.roleEligibility, "Role family mismatch");
  assert.ok(result.matchScore < 75);
});

test("multi-role profile keeps a genuine inventory target eligible for role-family matching", () => {
  const job = { title: "Inventory Controller", company: "Example Co", location: "Worldwide", tags: ["Excel", "Inventory Management"], description: "Requirements: inventory management and Excel experience." };
  const result = __scoreJobForTest(job, "Data Entry Operator / Stock Manager", ["Excel", "Inventory Management"], "");
  assert.notEqual(result.roleEligibility, "Role family mismatch");
  assert.ok(result.matchScore >= 75);
});

test("score breakdown is stable and uses the documented 40/45/15 weighting", () => {
  const job = { title: "Data Entry Specialist", company: "Example Co", location: "Worldwide", tags: ["Excel", "Data Entry"], description: "Requirements: Excel and data entry experience." };
  const result = __scoreJobForTest(job, "Data Entry Operator", ["Excel", "Data Entry"], "");
  const expected = Math.round((result.matchBreakdown.role * .4 + result.matchBreakdown.skills * .45 + result.matchBreakdown.location * .15));
  assert.equal(result.matchScore, expected);
});
