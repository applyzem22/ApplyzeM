const json = (status, payload) => new Response(JSON.stringify(payload), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });
  const projectUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const anonKey = process.env.SUPABASE_ANON_KEY || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!projectUrl || !anonKey || !serviceKey) {
    return json(503, { error: "Secure quota service is not configured. Auto-Apply quota reservation is unavailable." });
  }

  let requestBody = {};\n  try { requestBody = await request.json(); } catch { return json(400, { error: "A valid jobId is required." }); }\n  const jobId = typeof requestBody.jobId === "string" ? requestBody.jobId.trim() : "";\n  if (!jobId || jobId.length > 200) return json(400, { error: "A valid jobId is required." });\n\n  const authorization = request.headers.get("authorization") || "";
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return json(401, { error: "Sign in to reserve an Auto-Apply slot." });
  const accessToken = tokenMatch[1].trim();
  if (!accessToken || accessToken.length > 8192) return json(401, { error: "Invalid session token." });

  try {
    const identityResponse = await fetch(projectUrl + "/auth/v1/user", {
      headers: { apikey: anonKey, Authorization: "Bearer " + accessToken },
      signal: AbortSignal.timeout(8000)
    });
    if (!identityResponse.ok) return json(401, { error: "Your session could not be verified. Sign in again." });
    const identity = await identityResponse.json();
    if (!identity || typeof identity.id !== "string") return json(401, { error: "Your session could not be verified." });

    const quotaResponse = await fetch(projectUrl + "/rest/v1/rpc/consume_auto_apply_quota", {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: "Bearer " + serviceKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ p_user_id: identity.id, p_job_id: jobId }),
      signal: AbortSignal.timeout(8000)
    });
    if (!quotaResponse.ok) {
      return json(503, { error: "Quota service is unavailable. No application slot was reserved." });
    }
    const rows = await quotaResponse.json();
    const result = Array.isArray(rows) ? rows[0] : rows;
    if (!result || typeof result.allowed !== "boolean") {
      return json(503, { error: "Quota service returned an invalid response. No application slot was reserved." });
    }
    return json(result.allowed ? 200 : 429, {
      allowed: result.allowed,
      plan: result.plan,
      jobsUsed: result.jobs_used,
      dailyLimit: result.daily_limit,
      reason: result.reason
    });
  } catch {
    return json(503, { error: "Quota service could not be reached. No application slot was reserved." });
  }
}
