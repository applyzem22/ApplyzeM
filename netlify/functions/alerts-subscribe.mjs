import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export default async (request) => {
  const store = getStore("applyzem-job-alert-subscriptions");
  if (request.method === "POST") {
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
    const query = String(body.query || "").trim().slice(0, 120);
    const emailEnabled = body.emailEnabled === true;
    const whatsappEnabled = body.whatsappEnabled === true;
    const email = String(body.email || "").trim().toLowerCase();
    const whatsapp = String(body.whatsapp || "").trim();
    if (!query || (!emailEnabled && !whatsappEnabled)) return json({ error: "A job query and at least one consented delivery channel are required." }, 400);
    if (emailEnabled && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "A valid email address is required." }, 400);
    if (whatsappEnabled && !/^\+[1-9]\d{7,14}$/.test(whatsapp)) return json({ error: "WhatsApp number must include country code, for example +91..." }, 400);
    const id = randomUUID();
    const record = {
      id, query, location: String(body.location || "").trim().slice(0, 100),
      remote: body.remote === true, email: emailEnabled ? email : "",
      whatsapp: whatsappEnabled ? whatsapp : "", emailEnabled, whatsappEnabled,
      seen: [], createdAt: new Date().toISOString(), active: true
    };
    await store.setJSON(id, record);
    return json({ ok: true, id });
  }
  if (request.method === "DELETE") {
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
    const id = String(body.id || "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid subscription id." }, 400);
    const record = await store.get(id, { type: "json" });
    if (!record) return json({ ok: true });
    record.active = false;
    await store.setJSON(id, record);
    return json({ ok: true });
  }
  return json({ error: "Method not allowed." }, 405);
};
