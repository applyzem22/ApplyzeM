import { adapt } from "./_adapter.mjs";

async function handler() {
  const url = (process.env.SUPABASE_URL || "").replace(/\\/+$/, "");
  const key = process.env.SUPABASE_ANON_KEY || "";
  const json = (payload, status = 200) => new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });

  if (!url || !key) {
    return json({ ok: false, stage: "configuration", message: "Supabase URL or publishable key is missing on this deployment." }, 503);
  }

  try {
    const response = await fetch(url + "/auth/v1/health", {
      method: "GET",
      headers: { apikey: key, Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(8000)
    });
    const body = await response.text();
    return json({
      ok: response.ok,
      stage: "supabase-auth",
      status: response.status,
      message: response.ok ? "Supabase Auth is reachable from the Vercel server." : "Supabase Auth returned HTTP " + response.status + ".",
      detail: response.ok ? undefined : body.slice(0, 300)
    }, response.ok ? 200 : 502);
  } catch (error) {
    return json({
      ok: false,
      stage: "supabase-network",
      message: error?.name === "TimeoutError" ? "Vercel timed out while contacting Supabase Auth." : "Vercel could not reach Supabase Auth.",
      detail: error?.message || "Unknown network error."
    }, 502);
  }
}

export default adapt(handler);
