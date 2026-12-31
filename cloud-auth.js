(function () {
  "use strict";
  const byId = id => document.getElementById(id);
  const status = message => { const el = byId("cloudStatus"); if (el) el.textContent = message; };
  let client = null, user = null, applyingCloud = false;
  const keys = { profile: "applyzemProfile", applications: "applyzemApplications", alert: "applyzemJobAlert" };
  function read(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v ?? fallback; } catch { return fallback; } }
  function workspace() { return { user_id: user.id, profile: read(keys.profile, {}), applications: read(keys.applications, []), job_alert: read(keys.alert, null), updated_at: new Date().toISOString() }; }
  async function syncUp() {
    if (!client || !user) throw new Error("Sign in to enable cloud sync.");
    const row = workspace();
    const { error } = await client.from("user_workspace").upsert(row, { onConflict: "user_id" });
    if (error) throw error;
    status("Cloud backup updated just now. Resume files and resume text are not uploaded.");
  }
  async function syncDown() {
    if (!client || !user) return;
    const { data, error } = await client.from("user_workspace").select("profile,applications,job_alert").eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    if (!data) { await syncUp(); return; }
    applyingCloud = true;\n    localStorage.setItem(keys.profile, JSON.stringify(data.profile || {}));
    localStorage.setItem(keys.applications, JSON.stringify(Array.isArray(data.applications) ? data.applications : []));
    if (data.job_alert) localStorage.setItem(keys.alert, JSON.stringify(data.job_alert)); else localStorage.removeItem(keys.alert);
    if (typeof window.loadProfile === "function") window.loadProfile();
    if (typeof window.syncProfileToForms === "function") window.syncProfileToForms();
    if (typeof window.renderTracker === "function") window.renderTracker();
    if (typeof window.renderDashboard === "function") window.renderDashboard();
    if (typeof window.renderSavedAlert === "function") window.renderSavedAlert();
    applyingCloud = false;\n    status("Cloud data loaded. Your profile, tracker and alert settings are synced.");
  }
  function setSignedIn(value) {
    const signed = byId("cloudSignedIn"), out = byId("cloudSignOut");
    if (signed) signed.textContent = value ? "Signed in: " + value : "Not signed in";
    if (out) out.disabled = !value;
    ["cloudEmail", "cloudPassword", "cloudSignIn", "cloudSignUp"].forEach(id => { if (byId(id)) byId(id).disabled = !!value; });
  }
  async function init() {
    try {
      const cfgRes = await fetch("/.netlify/functions/app-config", { cache: "no-store" });
      const cfg = await cfgRes.json();
      if (!cfg.authAvailable || !window.supabase) { status("Cloud sync is not active yet. Configure SUPABASE_URL and SUPABASE_ANON_KEY in Netlify, then redeploy."); return; }
      client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
      const { data } = await client.auth.getSession();
      user = data.session?.user || null;
      setSignedIn(user?.email || "");
      if (user) await syncDown();
      client.auth.onAuthStateChange((_event, session) => {
        user = session?.user || null;
        setSignedIn(user?.email || "");
        if (user) syncDown().catch(e => status("Cloud load failed: " + e.message));
        else status("Signed out. Local browser data remains on this device.");
      });
    } catch (error) { status("Cloud setup error: " + error.message); }
  }
  const originalSetItem = Storage.prototype.setItem;\n  Storage.prototype.setItem = function (key, value) { originalSetItem.call(this, key, value); if (!applyingCloud && Object.values(keys).includes(key)) document.dispatchEvent(new Event("applyzem:local-change")); };\n  document.addEventListener("DOMContentLoaded", () => {
    byId("cloudSignUp")?.addEventListener("click", async () => {
      const email = byId("cloudEmail").value.trim(), password = byId("cloudPassword").value;
      if (!email || password.length < 8) return status("Enter a valid email and a password of at least 8 characters.");
      const { error } = await client.auth.signUp({ email, password });
      status(error ? error.message : "Signup started. Check your email if confirmation is enabled.");
    });
    byId("cloudSignIn")?.addEventListener("click", async () => {
      const { error } = await client.auth.signInWithPassword({ email: byId("cloudEmail").value.trim(), password: byId("cloudPassword").value });
      status(error ? error.message : "Signed in. Loading your cloud workspace…");
    });
    byId("cloudSignOut")?.addEventListener("click", async () => { const { error } = await client.auth.signOut(); status(error ? error.message : "Signed out."); });
    byId("cloudSyncNow")?.addEventListener("click", () => syncUp().catch(e => status("Sync failed: " + e.message)));
    document.addEventListener("applyzem:local-change", () => { if (user) syncUp().catch(e => status("Auto-sync failed: " + e.message)); });
    init();
  });
  window.ApplyzeMCloud = { sync: () => syncUp(), getUser: () => user };
})();