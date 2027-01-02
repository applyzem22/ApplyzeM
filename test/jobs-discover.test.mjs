import test from "node:test";
import assert from "node:assert/strict";
import { __normalizeArbeitnowForTest, __normalizeJobicyForTest, __matchesWorkModeForTest, __isLocationEligibleForTest } from "../netlify/functions/jobs-discover.mjs";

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
  assert.equal(__isLocationEligibleForTest({ location: "New York, USA" }, "York"), false);
});
