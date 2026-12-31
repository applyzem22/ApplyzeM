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
    applyingCloud = true;
    try {
      localStorage.setItem(keys.profile, JSON.stringify(data.profile || {}));
      localStorage.setItem(keys.applications, JSON.stringify(Array.isArray(data.applications) ? data.applications : []));
      if (data.job_alert) localStorage.setItem(keys.alert, JSON.stringify(data.job_alert)); else localStorage.removeItem(keys.alert);
      if (typeof window.loadProfile === "function") window.loadProfile();
      if (typeof window.syncProfileToForms === "function") window.syncProfileToForms();
      if (typeof window.renderTracker === "function") window.renderTracker();
      if (typeof window.renderDashboard === "function") window.renderDashboard();
      if (typeof window.renderSavedAlert === "function") window.renderSavedAlert();
    } finally {
      applyingCloud = false;
    }
    status("Cloud data loaded. Your profile, tracker and alert settings are synced.");
  }
  function setSignedIn(value) {
    const signed = byId("cloudSignedIn"), out = byId("cloudSignOut");
    if (signed) signed.textContent = value ? "Signed in: " + value : "Not signed in";
    if (out) out.disabled = !value;
    ["cloudEmail", "cloudPassword", "cloudSignIn", "cloudSignUp"].forEach(id => { if (byId(id)) byId(id).disabled = !!value; });
  }
  async function init() {
    try {
      const cfgRes = await fetch("/api/app-config", { cache: "no-store" });
      const cfg = await cfgRes.json();
      if (!cfg.authAvailable || !window.supabase) { status("Cloud sync is not active yet. Add SUPABASE_URL and SUPABASE_ANON_KEY to your hosting project environment variables for Production, then redeploy."); return; }
      // Check browser-to-Supabase reachability separately from SDK/auth failures.
      try {
        await fetch(cfg.supabaseUrl.replace(/\\/$/, "") + "/auth/v1/health", { cache: "no-store" });
      } catch (networkError) {
        status("Supabase is configured, but this browser cannot reach the Supabase Auth endpoint. Check network/DNS or browser privacy blocking, then retry.");
        return;
      }
      client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
      const { data, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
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
  const originalSetItem = Storage.prototype.setItem;
  let syncTimer = null, syncQueue = Promise.resolve();
  function queueSync() {
    if (!user || applyingCloud) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncQueue = syncQueue.then(() => user ? syncUp() : undefined).catch(e => status("Auto-sync failed: " + e.message));
    }, 700);
  }
  Storage.prototype.setItem = function (key, value) {
    originalSetItem.call(this, key, value);
    if (!applyingCloud && Object.values(keys).includes(key)) document.dispatchEvent(new Event("applyzem:local-change"));
  };
  document.addEventListener("DOMContentLoaded", () => {
    const requireClient = () => {
      if (!client) { status("Cloud service is unavailable. Check that SUPABASE_URL and SUPABASE_ANON_KEY are set for Production, then redeploy."); return false; }
      return true;
    };
    byId("cloudSignUp")?.addEventListener("click", async () => {
      if (!requireClient()) return;
      const email = byId("cloudEmail")?.value.trim() || "", password = byId("cloudPassword")?.value || "";
      if (!email || password.length < 8) return status("Enter a valid email and a password of at least 8 characters.");
      status("Creating your account…");
      try {
        const { error } = await client.auth.signUp({ email, password });
        status(error ? error.message : "Signup started. Check your email if confirmation is enabled.");
      } catch (error) { status("Signup failed: " + (error?.message || "Supabase request failed. Check network and project Auth settings.")); }
    });
    byId("cloudSignIn")?.addEventListener("click", async () => {
      if (!requireClient()) return;
      const email = byId("cloudEmail")?.value.trim() || "", password = byId("cloudPassword")?.value || "";
      if (!email || !password) return status("Enter your email and password.");
      status("Signing in…");
      try {
        const { error } = await client.auth.signInWithPassword({ email, password });
        status(error ? error.message : "Signed in. Loading your cloud workspace…");
      } catch (error) { status("Sign-in failed: " + (error?.message || "Supabase request failed. Check network and project Auth settings.")); }
    });
    byId("cloudSignOut")?.addEventListener("click", async () => {
      if (!requireClient()) return;
      try {
        const { error } = await client.auth.signOut();
        if (error) return status(error.message);
        if (byId("cloudPassword")) byId("cloudPassword").value = "";
        status("Signed out. Local browser data remains on this device.");
      } catch (error) { status("Sign-out failed: " + error.message); }
    });
    byId("cloudSyncNow")?.addEventListener("click", () => {
      if (!requireClient()) return;
      syncUp().catch(e => status("Sync failed: " + e.message));
    });
    document.addEventListener("applyzem:local-change", queueSync);
    init();
  });
  window.ApplyzeMCloud = { sync: () => syncUp(), getUser: () => user };
})();