"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync(require("node:path").join(__dirname, "..", "index.html"), "utf8");
const skillsMatch = html.match(/const skillNames=(\[[^\n]+\]);/);
const versionMatch = html.match(/const RESUME_ANALYSIS_VERSION='([^']+)'/);
const normaliseMatch = html.match(/function normaliseResumeText\([\s\S]*?\n\}/);
const termMatch = html.match(/function hasTerm\([\s\S]*?\n\}/);
const analyseMatch = html.match(/function analyseText\([\s\S]*?\n\}/);
assert.ok(skillsMatch && versionMatch && normaliseMatch && termMatch && analyseMatch, "local analyzer source must be present");
const context = { skillNames: vm.runInNewContext(skillsMatch[1]) };
vm.createContext(context);
vm.runInContext(normaliseMatch[0] + "\n" + termMatch[0] + "\nconst RESUME_ANALYSIS_VERSION=" + JSON.stringify(versionMatch[1]) + ";\n" + analyseMatch[0] + "\nthis.analyseText=analyseText;", context);

test("local analyzer has a versioned deterministic score and bounded breakdown", () => {
  const resume = "Aryan Sharma\naryan@example.com\n+91 9876543210\nMA English, University 2026\nProfessional Experience\nData Entry Operator, Lab 2025 - Present\nExcel, VLOOKUP, SQL, Power BI\nManaged 120 records and prepared 15 reports.\nProjects: developed a stock tracker.";
  const a = context.analyseText(resume, "Data Entry Operator");
  const b = context.analyseText(resume, "Data Entry Operator");
  assert.equal(a.version, "2.3.0");
  assert.equal(a.score, b.score);
  assert.deepEqual(a.breakdown, b.breakdown);
  assert.ok(a.score >= 0 && a.score <= 100);
  assert.equal(Object.values(a.breakdown).reduce((x,y)=>x+y,0),a.score);
});

test("skill matching uses whole terms and aliases without substring false positives", () => {
  const a = context.analyseText("Experience with JavaScript, PowerBI, MS Excel and stock management.", "");
  assert.ok(a.skills.includes("JavaScript"));
  assert.ok(a.skills.includes("Power BI"));
  assert.ok(a.skills.includes("Excel"));
  assert.ok(a.skills.includes("Inventory Management"));
  assert.ok(!a.skills.includes("Java"));
});

test("target-role fit only awards points for role tokens actually present", () => {
  const a = context.analyseText("Excel reporting and data entry experience.", "Data Entry Analyst");
  assert.deepEqual(Array.from(a.roleMatches), ["data", "entry"]);
  assert.equal(a.roleFit, 67);
  assert.ok(a.breakdown.targetRole < 6);
});

test("resume normalization is stable across line endings and unicode spaces", () => {
  const a = context.analyseText("Aryan\u00a0Sharma\r\nExcel", "");
  const b = context.analyseText("Aryan Sharma\nExcel", "");
  assert.equal(a.score, b.score);
  assert.equal(a.charactersExtracted, b.charactersExtracted);
});
