import { adapt } from "./_adapter.mjs";

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  }
});

async function handler(request) {
  if (request.method !== "GET") {
    return json(405, { ok: false, error: "Method not allowed." });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return json(503, {
      ok: false,
      configured: false,
      domainVerified: false,
      message: "Email service is not configured."
    });
  }

  try {
    const response = await fetch("https://api.resend.com/domains", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(8000)
    });

    if (response.status === 401 || response.status === 403) {
      return json(502, {
        ok: false,
        configured: true,
        keyValid: false,
        domainVerified: false,
        message: "Email provider rejected the configured API key."
      });
    }

    if (!response.ok) {
      return json(502, {
        ok: false,
        configured: true,
        keyValid: true,
        domainVerified: false,
        message: "Email provider could not be checked right now."
      });
    }

    const payload = await response.json();
    const domains = Array.isArray(payload?.data) ? payload.data : [];
    const verified = domains.filter((domain) => domain?.status === "verified");

    return json(200, {
      ok: true,
      configured: true,
      keyValid: true,
      domainCount: domains.length,
      verifiedDomainCount: verified.length,
      domainVerified: verified.length > 0,
      message: verified.length
        ? "A verified sender domain is available."
        : "API key is valid, but no verified sender domain is available yet."
    });
  } catch {
    return json(502, {
      ok: false,
      configured: true,
      domainVerified: false,
      message: "Email provider could not be reached."
    });
  }
}

export default adapt(handler);
