"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");

const loadHandler = async () => (await import("../netlify/functions/ai-resume-analysis.mjs?test=" + Date.now())).default;
const valid = { overallAssessment:"Clear, relevant profile.", strengths:["Relevant experience"], gaps:["Add measurable outcomes"], roleFit:"Good alignment with the stated role.", keywordSuggestions:["Reporting"], improvements:["Add dates"], experienceSummary:"Experience details are present.", score:78 };
const originalFetch = global.fetch;

test("AI endpoint rejects unsupported methods", async () => {
  const handler = await loadHandler();
  const response = await handler(new Request("https://example.test/api/ai-resume-analysis", { method:"GET" }));
  assert.equal(response.status,405);
});

test("AI endpoint requires a verified signed-in session before provider access", async () => {
  process.env.SUPABASE_URL = "https://supabase.example";
  process.env.SUPABASE_ANON_KEY = "test-anon";
  process.env.OPENAI_API_KEY = "test-openai";
  let called = false;
  global.fetch = async () => { called = true; throw new Error("must not call"); };
  try {
    const handler = await loadHandler();
    const response = await handler(new Request("https://example.test/api/ai-resume-analysis", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({resumeText:"x".repeat(250)}) }));
    assert.equal(response.status,401);
    assert.equal(called,false);
  } finally { global.fetch = originalFetch; }
});

test("AI endpoint verifies the account and validates structured provider output", async () => {
  process.env.SUPABASE_URL = "https://supabase.example";
  process.env.SUPABASE_ANON_KEY = "test-anon";
  process.env.OPENAI_API_KEY = "test-openai";
  global.fetch = async (url) => {
    if (String(url).includes("/auth/v1/user")) return new Response(JSON.stringify({id:"user-1"}),{status:200});
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(valid)}}]}),{status:200});
  };
  try {
    const handler = await loadHandler();
    const response = await handler(new Request("https://example.test/api/ai-resume-analysis", { method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer test-session"}, body:JSON.stringify({resumeText:"A resume with enough extractable text. ".repeat(8),preferredRole:"Analyst"}) }));
    assert.equal(response.status,200);
    const payload = await response.json();
    assert.equal(payload.mode,"OPENAI_AI");
    assert.equal(payload.analysis.score,78);
  } finally { global.fetch = originalFetch; }
});
