(function () {
  "use strict";
  const byId = id => document.getElementById(id);
  const status = message => { const el = byId("cloudStatus"); if (el) el.textContent = message; };
  let client = null, user = null, applyingCloud = false, syncInFlight = new Map();
  let activeStorageUserId = null, passwordRecoveryMode = false;
  const keys = { profile: "applyzemProfile", applications: "applyzemApplications", alert: "applyzemJobAlert", resumeRecord: "applyzemResumeRecord" };
  // Namespace workspace data by authenticated user. Never merge anonymous or
  // another account's browser data into the currently signed-in account.
  function workspaceStorageKey(key) {
    return activeStorageUserId && Object.values(keys).includes(String(key))
      ? "applyzem:user:" + activeStorageUserId + ":" + key
      : key;
  }
  function scopeLocalWorkspace(nextUserId) {
    activeStorageUserId = String(nextUserId || "").trim() || null;
    return false;
  }
  function read(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v ?? fallback; } catch { return fallback; } }
  function workspace(owner = user) { return { user_id: owner.id, profile: read(keys.profile, {}), applications: read(keys.applications, []), job_alert: read(keys.alert, null), updated_at: new Date().toISOString() }; }
  async function syncUp() {
    const syncUser = user;
    if (!client || !syncUser) throw new Error("Sign in to enable cloud sync.");
    const row = workspace(syncUser);
    const { error } = await client.from("user_workspace").upsert(row, { onConflict: "user_id" });
    if (error) throw error;
    if (user?.id === syncUser.id) status("Cloud backup updated just now. Resume files and resume text are not uploaded.");
  }
  function mergeApplications(cloudRows, localRows) {
    const merged = new Map();
    for (const item of [...(Array.isArray(cloudRows) ? cloudRows : []), ...(Array.isArray(localRows) ? localRows : [])]) {
      if (!item || typeof item !== "object") continue;
      const key = String(item.id || (String(item.link || "") + "|" + String(item.company || "") + "|" + String(item.title || "")));
      const prior = merged.get(key);
      merged.set(key, prior ? { ...prior, ...item } : item);
    }
    return [...merged.values()].slice(-5000);
  }
  async function syncDown() {
    const syncUser = user;
    if (!client || !syncUser) return;
    const userId = syncUser.id;
    if (syncInFlight.has(userId)) return syncInFlight.get(userId);
    const task = (async () => {
      const { data, error } = await client.from("user_workspace").select("profile,applications,job_alert").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      // Ignore a late response from a session that has already changed.
      if (user?.id !== userId) return;
      if (!data) { await syncUp(); return; }
      const localProfile = read(keys.profile, {});
      const localApplications = read(keys.applications, []);
      const localAlert = read(keys.alert, null);
      const nonEmptyLocalProfile = Object.fromEntries(Object.entries(localProfile || {}).filter(([, value]) => typeof value !== "string" || value.trim() !== ""));
      const mergedProfile = { ...(data.profile || {}), ...nonEmptyLocalProfile };
      const mergedApplications = mergeApplications(data.applications, localApplications);
      const mergedAlert = localAlert || data.job_alert || null;
      applyingCloud = true;
      try {
        localStorage.setItem(keys.profile, JSON.stringify(mergedProfile));
        localStorage.setItem(keys.applications, JSON.stringify(mergedApplications));
        if (mergedAlert) localStorage.setItem(keys.alert, JSON.stringify(mergedAlert)); else localStorage.removeItem(keys.alert);
        if (typeof window.loadProfile === "function") window.loadProfile();
        if (typeof window.syncProfileToForms === "function") window.syncProfileToForms();
        if (typeof window.renderTracker === "function") window.renderTracker();
        if (typeof window.renderDashboard === "function") window.renderDashboard();
        if (typeof window.renderSavedAlert === "function") window.renderSavedAlert();
      } finally { applyingCloud = false; }
      if (user?.id !== userId) return;
      await syncUp();
      if (user?.id === userId) status("Cloud sync complete. This account's device and cloud data were combined; resume files and text stay on this device.");
    })();
    syncInFlight.set(userId, task);
    try { await task; } finally { if (syncInFlight.get(userId) === task) syncInFlight.delete(userId); }
  }
  function setSignedIn(value) {
    activeStorageUserId = user?.id || null;
    const signedIn = !!value, recovering = signedIn && passwordRecoveryMode;
    const signed = byId("cloudSignedIn"), out = byId("cloudSignOut");
    if (signed) { signed.textContent = recovering ? "Password recovery verified. Choose a new password." : value ? "Signed in as " + value : "Not signed in"; signed.classList.toggle("signed-in", signedIn); }
    const badge = byId("workspaceAccountBadge");
    if (badge) { badge.textContent = signedIn ? "● Signed in" : "○ Not signed in"; badge.classList.toggle("signed-in", signedIn); }
    if (out) out.disabled = !signedIn;
    if (byId("cloudEmail")) byId("cloudEmail").disabled = signedIn;
    if (byId("cloudPassword")) {
      byId("cloudPassword").disabled = signedIn && !recovering;
      if (signedIn && !recovering) byId("cloudPassword").value = "";
      if (recovering) byId("cloudPassword").autocomplete = "new-password";
    }
    if (byId("cloudEmailField")) byId("cloudEmailField").classList.toggle("hidden", signedIn);
    if (byId("cloudPasswordField")) byId("cloudPasswordField").classList.toggle("hidden", signedIn && !recovering);
    if (byId("cloudPasswordHelp")) byId("cloudPasswordHelp").classList.toggle("hidden", signedIn && !recovering);
    ["cloudSignIn", "cloudSignUp", "cloudRecover"].forEach(id => { if (byId(id)) byId(id).classList.toggle("hidden", signedIn); });
    if (byId("cloudUpdatePassword")) byId("cloudUpdatePassword").classList.toggle("hidden", !recovering);
    if (byId("cloudSyncNow")) byId("cloudSyncNow").classList.toggle("hidden", !signedIn || recovering);
  }
  async function init() {
    setSignedIn("");
    let initStage = "configuration";
    try {
      const cfgRes = await fetch("/api/app-config", { cache: "no-store" });
      if (!cfgRes.ok) throw new Error("ApplyzeM configuration endpoint returned HTTP " + cfgRes.status + ".");
      const cfg = await cfgRes.json();
      if (!cfg.authAvailable || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
        status("Cloud sync is not configured on this deployment. Check that SUPABASE_URL and SUPABASE_ANON_KEY are set in your hosting project environment variables for Production, then redeploy.");
        return;
      }
      initStage = "Supabase server connectivity";
      const healthRes = await fetch("/api/supabase-auth-health", { cache: "no-store" });
      let health = {};
      try { health = await healthRes.json(); } catch (_) {}
      if (!healthRes.ok || !health.ok) {
        const detail = health.message || ("Health check returned HTTP " + healthRes.status);
        throw new Error("Supabase Auth connection check failed: " + detail + (health.detail ? " (" + health.detail + ")" : ""));
      }
      // The optional UMD CDN script can be blocked or fail to expose its global
      // in some mobile browsers. Fall back to the ESM build instead of silently
      // leaving the account controls unusable.
      initStage = "Supabase client library";
      let supabaseSdk = window.supabase;
      if (!supabaseSdk?.createClient) {
        try { supabaseSdk = await import("https://esm.sh/@supabase/supabase-js@2"); }
        catch (sdkError) {
          throw new Error("Supabase client library could not load. Check the browser connection or content blocker, then refresh. (" + (sdkError?.message || "SDK load failed") + ")");
        }
      }
      const createClient = supabaseSdk.createClient || supabaseSdk.default?.createClient;
      if (typeof createClient !== "function") throw new Error("Supabase client library loaded without createClient.");
      client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
      initStage = "Supabase browser session";
      const { data, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      passwordRecoveryMode = /(?:^|[&#])type=recovery(?:&|$)/.test(String(window.location.hash || "").slice(1));
      user = data.session?.user || null;
      if (user) scopeLocalWorkspace(user.id);
      setSignedIn(user?.email || "");
      if (user) await syncDown();
      client.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY") passwordRecoveryMode = true;
        user = session?.user || null;
        if (user) scopeLocalWorkspace(user.id);
        setSignedIn(user?.email || "");
        if (user) syncDown().catch(e => status("Cloud sync failed: " + e.message));
        else status("Signed out. Each account's cloud workspace remains separate; anonymous local data remains on this device.");
      });
    } catch (error) {
      const message = error?.message || "Unknown initialization error.";
      status("Cloud setup failed during " + initStage + ": " + message + " Your local profile and tracker remain available on this device.");
    }
  }
  const originalGetItem = Storage.prototype.getItem;
  const originalSetItem = Storage.prototype.setItem;
  const originalRemoveItem = Storage.prototype.removeItem;
  let syncTimer = null, syncQueue = Promise.resolve();
  function queueSync() {
    if (!user || applyingCloud) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncQueue = syncQueue.then(() => user ? syncUp() : undefined).catch(e => status("Auto-sync failed: " + e.message));
    }, 700);
  }
  Storage.prototype.getItem = function (key) {
    return originalGetItem.call(this, this === window.localStorage ? workspaceStorageKey(key) : key);
  };
  Storage.prototype.setItem = function (key, value) {
    const workspaceKey = this === window.localStorage && Object.values(keys).includes(String(key));
    originalSetItem.call(this, this === window.localStorage ? workspaceStorageKey(key) : key, value);
    if (!applyingCloud && workspaceKey) document.dispatchEvent(new Event("applyzem:local-change"));
  };
  Storage.prototype.removeItem = function (key) {
    originalRemoveItem.call(this, this === window.localStorage ? workspaceStorageKey(key) : key);
  };
  document.addEventListener("DOMContentLoaded", () => {
    const requireClient = () => {
      if (!client) { status("Cloud service is unavailable. Check that SUPABASE_URL and SUPABASE_ANON_KEY are set for Production, then redeploy."); return false; }
      return true;
    };
    byId("cloudSignUp")?.addEventListener("click", async () => {
      if (byId("cloudPassword")) byId("cloudPassword").autocomplete = "new-password";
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
      if (byId("cloudPassword")) byId("cloudPassword").autocomplete = "current-password";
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
        passwordRecoveryMode = false;
        if (byId("cloudPassword")) byId("cloudPassword").value = "";
        status("Signed out. Local browser data remains on this device.");
      } catch (error) { status("Sign-out failed: " + error.message); }
    });
    byId("cloudRecover")?.addEventListener("click", async () => {
      if (!requireClient()) return;
      const email = byId("cloudEmail")?.value.trim() || "";
      if (!email) return status("Enter your account email first.");
      status("Requesting a password recovery email…");
      try {
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + window.location.pathname });
        if (error) return status("Password recovery could not be started: " + error.message);
        status("If an account exists for that email, a password recovery link has been sent. Check your inbox and spam folder.");
      } catch (error) { status("Password recovery failed: " + (error?.message || "Supabase request failed.")); }
    });
    byId("cloudUpdatePassword")?.addEventListener("click", async () => {
      if (!requireClient()) return;
      const password = byId("cloudPassword")?.value || "";
      if (!passwordRecoveryMode || !user) return status("Open the password recovery link from your email first.");
      if (password.length < 8) return status("Choose a new password with at least 8 characters.");
      status("Updating your password…");
      try {
        const { error } = await client.auth.updateUser({ password });
        if (error) return status("Password update failed: " + error.message);
        passwordRecoveryMode = false;
        if (byId("cloudPassword")) byId("cloudPassword").value = "";
        setSignedIn(user?.email || "");
        status("Your password was updated successfully. Your account remains signed in.");
      } catch (error) { status("Password update failed: " + (error?.message || "Supabase request failed.")); }
    });
    byId("cloudSyncNow")?.addEventListener("click", () => {
      if (!requireClient()) return;
      syncUp().catch(e => status("Sync failed: " + e.message));
    });
    document.addEventListener("applyzem:local-change", queueSync);
    init();
  });
  window.ApplyzeMCloud = { sync: () => syncUp(), getUser: () => user, getAccessToken: async () => { if (!client) return null; try { const { data, error } = await client.auth.getSession(); return error ? null : (data.session?.access_token || null); } catch { return null; } } };
})();