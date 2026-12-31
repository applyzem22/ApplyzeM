export default async function handler(_req, res) {
  const send = (status, payload) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(payload));
  };

  const url = (process.env.SUPABASE_URL || "").replace(/\\/+$/, "");
  const key = process.env.SUPABASE_ANON_KEY || "";
  if (!url || !key) {
    return send(503, {
      ok: false,
      stage: "configuration",
      message: "Supabase URL or publishable key is missing on this deployment."
    });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try {
      response = await fetch(url + "/auth/v1/health", {
        method: "GET",
        headers: { apikey: key, Authorization: "Bearer " + key },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    const body = await response.text();
    return send(response.ok ? 200 : 502, {
      ok: response.ok,
      stage: "supabase-auth",
      status: response.status,
      message: response.ok
        ? "Supabase Auth is reachable from the Vercel server."
        : "Supabase Auth returned HTTP " + response.status + ".",
      detail: response.ok ? undefined : body.slice(0, 300)
    });
  } catch (error) {
    return send(502, {
      ok: false,
      stage: "supabase-network",
      message: error?.name === "AbortError"
        ? "Vercel timed out while contacting Supabase Auth."
        : "Vercel could not reach Supabase Auth.",
      detail: error?.message || "Unknown network error."
    });
  }
}
