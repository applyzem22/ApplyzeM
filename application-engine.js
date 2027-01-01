"use strict";

/**
 * ApplyzeM application safety core.
 * This module deliberately does not submit forms or invent answers.
 * Platform adapters must provide verified form mappings before a submission
 * can be enabled for a host.
 */
const PLATFORM_HOSTS = Object.freeze({
  linkedin: ["linkedin.com"],
  indeed: ["indeed.com"],
  naukri: ["naukri.com"],
  foundit: ["foundit.in", "foundit.com"],
  direct: []
});

const REQUIRED_PROFILE_FIELDS = Object.freeze(["fullName", "email"]);

function normaliseHost(value) {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return ""; }
}

function detectPlatform(value) {
  const host = normaliseHost(value);
  if (!host) return "unknown";
  for (const [platform, domains] of Object.entries(PLATFORM_HOSTS)) {
    if (platform !== "direct" && domains.some(domain => host === domain || host.endsWith("." + domain))) return platform;
  }
  return "direct";
}

function validateCandidate(profile = {}) {
  const missing = REQUIRED_PROFILE_FIELDS.filter(key => !String(profile[key] || "").trim());
  const invalid = [];
  const email = String(profile.email || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid.push("email");
  const phone = String(profile.phone || "").trim();
  if (phone && !/^[+()\d .-]{7,30}$/.test(phone)) invalid.push("phone");
  return { valid: missing.length === 0 && invalid.length === 0, missing, invalid };
}

function buildApplicationPlan(jobs, profile, options = {}) {
  const threshold = Number(options.threshold ?? 75);
  const validation = validateCandidate(profile);
  const seen = new Set();
  const items = [];
  for (const job of Array.isArray(jobs) ? jobs : []) {
    let url;
    try {
      url = new URL(job.url);
      if (!["http:", "https:"].includes(url.protocol)) continue;
    } catch { continue; }
    const key = url.href.replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const match = Number(job.matchScore);
    if (!Number.isFinite(match) || match < threshold) continue;
    const platform = detectPlatform(url.href);
    items.push({
      jobId: String(job.id || key),
      url: url.href,
      platform,
      matchScore: match,
      status: validation.valid ? "needs-platform-adapter" : "profile-incomplete",
      missingProfileFields: validation.missing,
      invalidProfileFields: validation.invalid,
      submissionEnabled: false
    });
  }
  items.sort((a, b) => b.matchScore - a.matchScore);
  return {
    threshold,
    eligibleCount: items.length,
    profileValid: validation.valid,
    items,
    note: "No application is submitted by this planning layer. Enable submission only through a tested, authenticated platform adapter with verified field mappings."
  };
}

module.exports = { detectPlatform, validateCandidate, buildApplicationPlan };
