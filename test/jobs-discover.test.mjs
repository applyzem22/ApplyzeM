import test from "node:test";
import assert from "node:assert/strict";
import { __normalizeArbeitnowForTest, __matchesWorkModeForTest } from "../netlify/functions/jobs-discover.mjs";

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
