export default async function handler() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_ANON_KEY || "";
  if (!url || !key) {
    return new Response(JSON.stringify({ ok: false, stage: "configuration", message: "Supabase URL or publishable key is missing on this deployment." }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
  try {
    const response = await fetch(url + "/auth/v1/health", {
      method: "GET",
      headers: { apikey: key, Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(8000)
    });
    const body = await response.text();
    return new Response(JSON.stringify({
      ok: response.ok,
      stage: "supabase-auth",
      status: response.status,
      message: response.ok ? "Supabase Auth is reachable from the Vercel server." : "Supabase Auth returned HTTP " + response.status + ".",
      detail: response.ok ? undefined : body.slice(0, 300)
    }), {
      status: response.ok ? 200 : 502,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      ok: false,
      stage: "supabase-network",
      message: error?.name === "TimeoutError" ? "Vercel timed out while contacting Supabase Auth." : "Vercel could not reach Supabase Auth.",
      detail: error?.message || "Unknown network error."
    }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
}
