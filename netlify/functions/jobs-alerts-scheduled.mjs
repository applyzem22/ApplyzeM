import { getStore } from "@netlify/blobs";

export const config = { schedule: "*/30 * * * *" };

const clean = value => String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
function remoteOk(item) {
  if (!item.position || !item.company || !/^https?:\/\//i.test(item.url || "")) return null;
  return { id: "remoteok-" + String(item.id || item.url), title: clean(item.position), company: clean(item.company), location: clean(item.location || "Remote"), description: clean(item.description), url: item.url, remote: true, tags: Array.isArray(item.tags) ? item.tags : [] };
}
function arbeitnow(item) {
  if (!item.title || !item.company_name || !/^https?:\/\//i.test(item.url || "")) return null;
  return { id: "arbeitnow-" + String(item.slug || item.url), title: clean(item.title), company: clean(item.company_name), location: clean(item.location || "Not specified"), description: clean(item.description), url: item.url, remote: !!item.remote, tags: Array.isArray(item.tags) ? item.tags : [] };
}
async function loadJobs() {
  const headers = { "User-Agent": "ApplyzeM-Job-Alerts/1.0" };
  const responses = await Promise.allSettled([
    fetch("https://remoteok.com/api", { headers, signal: AbortSignal.timeout(15000) }),
    fetch("https://www.arbeitnow.com/api/job-board-api", { headers, signal: AbortSignal.timeout(15000) })
  ]);
  const jobs = [];
  if (responses[0].status === "fulfilled" && responses[0].value.ok) {
    const data = await responses[0].value.json();
    if (Array.isArray(data)) jobs.push(...data.slice(1).map(remoteOk).filter(Boolean));
  }
  if (responses[1].status === "fulfilled" && responses[1].value.ok) {
    const data = await responses[1].value.json();
    if (Array.isArray(data.data)) jobs.push(...data.data.map(arbeitnow).filter(Boolean));
  }
  return [...new Map(jobs.map(job => [job.url, job])).values()];
}
const queryTerms = value => String(value || "").normalize("NFKC").toLowerCase().split(/[,;|]+/).map(term => term.replace(/\s+/g, " ").trim()).filter(Boolean);
const matches = (job, sub) => {
  const haystack = [job.title, job.company, job.location, job.description, ...(Array.isArray(job.tags) ? job.tags : [])].join(" ").normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
  const terms = queryTerms(sub.query);
  const queryMatch = !terms.length || terms.some(term => haystack.includes(term));
  return queryMatch &&
    (!sub.location || job.location.toLowerCase().includes(String(sub.location).toLowerCase())) &&
    (!sub.remote || job.remote === true);
};
const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

async function sendEmail(to, jobs) {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) throw new Error("Email provider is not configured.");
  const items = jobs.map(job => '<li><b>' + escapeHtml(job.title) + '</b> — ' + escapeHtml(job.company) + ' (' + escapeHtml(job.location) + ')<br><a href="' + escapeHtml(job.url) + '">View original listing</a></li>').join("");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM_EMAIL, to: [to], subject: "New job matches from ApplyzeM", html: "<h2>Your new job matches</h2><ul>" + items + "</ul><p>Always verify the vacancy on the employer's official website.</p>" })
  });
  if (!response.ok) throw new Error("Resend delivery failed: " + response.status);
  return true;
}
async function sendWhatsApp(to, jobs) {
  const token = process.env.META_WA_ACCESS_TOKEN, phoneId = process.env.META_WA_PHONE_NUMBER_ID;
  const template = process.env.META_WA_TEMPLATE_NAME, language = process.env.META_WA_TEMPLATE_LANGUAGE || "en";
  if (!token || !phoneId || !template) throw new Error("WhatsApp provider or approved template is not configured.");
  const job = jobs[0];
  const response = await fetch("https://graph.facebook.com/" + (process.env.META_GRAPH_VERSION || "v22.0") + "/" + phoneId + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: to.replace(/^\+/, ""), type: "template",
      template: { name: template, language: { code: language }, components: [{ type: "body", parameters: [
        { type: "text", text: job.title.slice(0, 100) },
        { type: "text", text: job.company.slice(0, 100) },
        { type: "text", text: job.url.slice(0, 500) }
      ] }] }
    })
  });
  if (!response.ok) throw new Error("Meta WhatsApp delivery failed: " + response.status);
  return true;
}

export default async () => {
  const store = getStore("applyzem-job-alert-subscriptions");
  const listed = await store.list();
  if (!listed.blobs?.length) return new Response("No active job alert subscriptions.");
  const jobs = await loadJobs();
  let delivered = 0;
  for (const item of listed.blobs) {
    const sub = await store.get(item.key, { type: "json" });
    if (!sub || !sub.active) continue;
    const legacySeen = Array.isArray(sub.seen) ? sub.seen : [];
    const seenEmail = Array.isArray(sub.seenEmail) ? sub.seenEmail : legacySeen;
    const seenWhatsApp = Array.isArray(sub.seenWhatsApp) ? sub.seenWhatsApp : legacySeen;
    const fresh = jobs.filter(job => matches(job, sub));
    const emailJobs = sub.emailEnabled && sub.email ? fresh.filter(job => !seenEmail.includes(job.id)).slice(0, 10) : [];
    const whatsappJobs = sub.whatsappEnabled && sub.whatsapp ? fresh.filter(job => !seenWhatsApp.includes(job.id)).slice(0, 10) : [];
    let changed = false;
    if (emailJobs.length) {
      try {
        await sendEmail(sub.email, emailJobs);
        sub.seenEmail = [...new Set([...seenEmail, ...emailJobs.map(job => job.id)])].slice(-500);
        changed = true;
      } catch (error) {
        console.error("Email alert delivery failed for subscription " + sub.id + ": " + error.message);
      }
    }
    if (whatsappJobs.length) {
      try {
        await sendWhatsApp(sub.whatsapp, whatsappJobs);
        sub.seenWhatsApp = [...new Set([...seenWhatsApp, ...whatsappJobs.map(job => job.id)])].slice(-500);
        changed = true;
      } catch (error) {
        console.error("WhatsApp alert delivery failed for subscription " + sub.id + ": " + error.message);
      }
    }
    if (changed) {
      sub.seen = [...new Set([...(Array.isArray(sub.seen) ? sub.seen : []), ...(Array.isArray(sub.seenEmail) ? sub.seenEmail : []), ...(Array.isArray(sub.seenWhatsApp) ? sub.seenWhatsApp : [])])].slice(-500);
      sub.lastCheckedAt = new Date().toISOString();
      await store.setJSON(sub.id, sub);
      delivered += 1;
    }
  }
  return new Response("Checked subscriptions; delivered alerts for " + delivered + ".");
};
