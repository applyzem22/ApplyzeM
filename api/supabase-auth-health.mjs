export default async function handler(_req, res) {
  const send = (status, payload) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(payload));
  };

  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_ANON_KEY || "";
  if (!url || !key) {
    return send(503, {
      ok: false,
      stage: "configuration",
      message: "Supabase URL or publishable key is missing on this deployment."
    });
  }

  const controller = new AbortController();
  let timer;
  try {
    const result = await Promise.race([
      (async () => {
        const response = await fetch(url + "/auth/v1/health", {
          method: "GET",
          headers: { apikey: key, Authorization: "Bearer " + key },
          signal: controller.signal
        });
        const body = await response.text();
        return { response, body };
      })(),
      new Promise(resolve => {
        timer = setTimeout(() => {
          controller.abort();
          resolve({ timedOut: true });
        }, 6000);
      })
    ]);
    clearTimeout(timer);

    if (result.timedOut) {
      return send(504, {
        ok: false,
        stage: "supabase-network",
        message: "Supabase Auth did not respond within 6 seconds from the Vercel server."
      });
    }

    const { response, body } = result;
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
    clearTimeout(timer);
    return send(502, {
      ok: false,
      stage: "supabase-network",
      message: error?.name === "AbortError"
        ? "Vercel timed out while contacting Supabase Auth."
        : "Vercel could not reach Supabase Auth.",
      detail: error?.message || "Unknown network error.",
      causeName: error?.cause?.name || null,
      causeCode: error?.cause?.code || null,
      causeMessage: error?.cause?.message || null
    });
  }
}
