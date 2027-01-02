import handler from "../netlify/functions/razorpay-webhook.mjs";

export const config = { api: { bodyParser: false } };

export default async function razorpayWebhook(req, res) {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const url = new URL(req.url || "/api/razorpay-webhook", "https://" + (req.headers.host || "localhost"));
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers || {})) {
      if (Array.isArray(value)) headers.set(key, value.join(", "));
      else if (value !== undefined) headers.set(key, String(value));
    }
    const request = new Request(url, {
      method: req.method || "POST",
      headers,
      body: rawBody
    });
    const response = await handler(request);
    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.end(await response.text());
  } catch {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Webhook request could not be processed." }));
  }
}
