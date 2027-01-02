(function () {
  "use strict";
  const byId = id => document.getElementById(id);
  const status = message => { const el = byId("cloudStatus"); if (el) el.textContent = message; };
  let client = null, user = null, applyingCloud = false, syncInFlight = null;
  const keys = { profile: "applyzemProfile", applications: "applyzemApplications", alert: "applyzemJobAlert" };
  const ownerKey = "applyzemWorkspaceOwner";
  function isolateLocalWorkspace(nextUserId) {
    const previousOwner = localStorage.getItem(ownerKey);
    if (previousOwner && previousOwner !== nextUserId) {
      applyingCloud = true;
      try {
        Object.values(keys).forEach(key => localStorage.removeItem(key));
        localStorage.removeItem("applyzemAlertSeen");
      } finally { applyingCloud = false; }
    }
    localStorage.setItem(ownerKey, nextUserId);
  }
  function read(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v ?? fallback; } catch { return fallback; } }
  function workspace() { return { user_id: user.id, profile: read(keys.profile, {}), applications: read(keys.applications, []), job_alert: read(keys.alert, null), updated_at: new Date().toISOString() }; }
  async function syncUp() {
    if (!client || !user) throw new Error("Sign in to enable cloud sync.");
    const row = workspace();
    const { error } = await client.from("user_workspace").upsert(row, { onConflict: "user_id" });
    if (error) throw error;
    status("Cloud backup updated just now. Resume files and resume text are not uploaded.");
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
    if (!client || !user) return;
    if (syncInFlight) return syncInFlight;
    syncInFlight = (async () => {
      const { data, error } = await client.from("user_workspace").select("profile,applications,job_alert").eq("user_id", user.id).maybeSingle();
      if (error) throw error;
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
      await syncUp();
      status("Cloud sync complete. Device and cloud data were safely combined; resume files and text stay on this device.");
    })();
    try { await syncInFlight; } finally { syncInFlight = null; }
  }
  async function refreshSubscriptionStatus() {
    const panel = byId("subscriptionStatus");
    if (!panel) return;
    if (!user || !client) { panel.textContent = "Sign in to view your current plan and daily usage."; return; }
    panel.textContent = "Loading your verified subscription status…";
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session has expired. Sign in again.");
      const response = await fetch("/api/subscription-status", {
        headers: { Authorization: "Bearer " + token }, cache: "no-store"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Subscription status is unavailable.");
      const names = { free: "Free", premium: "Premium", full: "Full Premium" };
      const usage = result.dailyLimit === 2147483647
        ? String(result.jobsUsed) + " used · no fixed daily cap"
        : String(result.jobsUsed) + "/" + String(result.dailyLimit) + " daily slots used";
      const period = result.currentPeriodEnd
        ? " · current period ends " + new Date(result.currentPeriodEnd).toLocaleDateString()
        : "";
      const cancellation = result.cancelAtPeriodEnd ? " · cancellation scheduled" : "";
      panel.textContent = result.disputeHold
        ? "Payment dispute under review. Paid Auto-Apply capacity is paused until the case is resolved."
        : "Current plan: " + (names[result.plan] || "Free") + " · " + usage + period + cancellation;
      const cancelButton = byId("cancelSubscription");
      if (cancelButton) cancelButton.hidden = result.plan === "free" || result.cancelAtPeriodEnd || result.disputeHold;
    } catch (error) {
      panel.textContent = "Could not load plan status: " + (error?.message || "Please try again.");
    }
  }
  function setSignedIn(value) {
    const signed = byId("cloudSignedIn"), out = byId("cloudSignOut");
    if (signed) { signed.textContent = value ? "Signed in as " + value : "Not signed in"; signed.classList.toggle("signed-in", !!value); }
    const badge = byId("workspaceAccountBadge");
    if (badge) { badge.textContent = value ? "● Signed in" : "○ Not signed in"; badge.classList.toggle("signed-in", !!value); }
    if (out) out.disabled = !value;
    ["cloudEmail", "cloudPassword"].forEach(id => { if (byId(id)) { byId(id).disabled = !!value; if (value && id === "cloudPassword") byId(id).value = ""; } });
    ["cloudEmailField", "cloudPasswordField", "cloudPasswordHelp"].forEach(id => {
      if (byId(id)) byId(id).classList.toggle("hidden", !!value);
    });
    ["cloudSignIn", "cloudSignUp"].forEach(id => { if (byId(id)) byId(id).classList.toggle("hidden", !!value); });
    if (byId("cloudSyncNow")) byId("cloudSyncNow").classList.toggle("hidden", !value);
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
      user = data.session?.user || null;
      setSignedIn(user?.email || "");
      if (user) { isolateLocalWorkspace(user.id); await syncDown(); await refreshSubscriptionStatus(); }
      client.auth.onAuthStateChange((_event, session) => {
        user = session?.user || null;
        setSignedIn(user?.email || "");
        if (user) { isolateLocalWorkspace(user.id); syncDown().catch(e => status("Cloud sync failed: " + e.message)); refreshSubscriptionStatus(); }
        else { status("Signed out. Local browser data remains on this device."); refreshSubscriptionStatus(); }
      });
    } catch (error) {
      const message = error?.message || "Unknown initialization error.";
      status("Cloud setup failed during " + initStage + ": " + message + " Your local profile and tracker remain available on this device.");
    }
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
        if (byId("cloudPassword")) byId("cloudPassword").value = "";
        status("Signed out. Local browser data remains on this device.");
      } catch (error) { status("Sign-out failed: " + error.message); }
    });
    byId("cloudSyncNow")?.addEventListener("click", () => {
      if (!requireClient()) return;
      syncUp().catch(e => status("Sync failed: " + e.message));
    });
    byId("refreshSubscriptionStatus")?.addEventListener("click", () => refreshSubscriptionStatus());
    byId("cancelSubscription")?.addEventListener("click", async () => {
      if (!user || !client) return status("Sign in to manage your subscription.");
      if (!window.confirm("Schedule cancellation at the end of your current billing period? Your paid access remains active until that date.")) return;
      const button = byId("cancelSubscription");
      if (button) button.disabled = true;
      const panel = byId("subscriptionStatus");
      if (panel) panel.textContent = "Scheduling cancellation securely with Razorpay…";
      try {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        const token = data.session?.access_token;
        if (!token) throw new Error("Your session has expired. Sign in again.");
        const response = await fetch("/api/razorpay-cancel-subscription", {
          method: "POST", headers: { Authorization: "Bearer " + token }, cache: "no-store"
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.cancelled) throw new Error(result.error || "Cancellation could not be scheduled.");
        if (panel) panel.textContent = "Cancellation scheduled. Your paid plan remains active until the current billing period ends.";
        await refreshSubscriptionStatus();
      } catch (error) {
        if (panel) panel.textContent = "Could not schedule cancellation: " + (error?.message || "Please try again.");
      } finally {
        if (button) button.disabled = false;
      }
    });
    document.addEventListener("applyzem:local-change", queueSync);
    init();
  });
  window.ApplyzeMCloud = { sync: () => syncUp(), getUser: () => user, refreshSubscriptionStatus, getAccessToken: async () => { if (!client) return null; const { data, error } = await client.auth.getSession(); if (error) throw error; return data.session?.access_token || null; } };
})();