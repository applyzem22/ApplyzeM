"use strict";
(() => {
  const byId = id => document.getElementById(id);
  const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; } };
  const writeStatus = message => { const el = byId("resumeManagerStatus"); if (el) el.textContent = message; };
  function render() {
    const record = readJson("applyzemResumeRecord", null);
    const host = byId("resumeManagerSummary");
    if (!host) return;
    if (!record) {
      host.textContent = "No resume analysis saved yet. Analyse a PDF or DOCX to create a private profile snapshot.";
      byId("useResumeProfile").disabled = true;
      byId("removeResumeProfile").disabled = true;
      return;
    }
    const date = record.analysedAt ? new Date(record.analysedAt) : null;
    host.textContent = record.fileName + " · " + Math.round((record.fileSize || 0) / 1024) + " KB · " +
      (date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Date unavailable") +
      " · Score " + record.score + "/100 · Engine " + record.version;
    byId("useResumeProfile").disabled = !record.details;
    byId("removeResumeProfile").disabled = false;
  }
  function saveSnapshot() {
    const result = byId("resumeResult");
    const details = readJson("applyzemResumeDetails", null);
    const analysis = readJson("applyzemResumeProfile", null);
    const file = byId("resume")?.files?.[0];
    if (!result || result.classList.contains("hidden") || !details || !analysis || !file) return;
    const record = {
      schemaVersion: 1,
      fileName: String(file.name || "Resume").slice(0, 180),
      fileSize: Number(file.size) || 0,
      fileType: file.type || "",
      analysedAt: new Date().toISOString(),
      score: Math.max(0, Math.min(100, Number(analysis.analysisScore) || 0)),
      version: String(analysis.version || "unknown").slice(0, 30),
      details: {
        name: String(details.name || "").slice(0, 100),
        email: String(details.email || "").slice(0, 160),
        phone: String(details.phone || "").slice(0, 30),
        location: String(details.location || "").slice(0, 100),
        education: String(details.education || "").slice(0, 240),
        experience: String(details.experience || "").slice(0, 240),
        targetRole: String(details.targetRole || "").slice(0, 120),
        skills: Array.isArray(details.skills) ? details.skills.filter(x => typeof x === "string").slice(0, 40).map(x => x.slice(0, 60)) : []
      }
    };
    localStorage.setItem("applyzemResumeRecord", JSON.stringify(record));
    render();
    writeStatus("Resume analysis snapshot saved privately on this device for this account. The original file was not uploaded. Full resume text is only sent to the AI provider if you separately consent to an AI review.");
  }
  function useProfile() {
    const record = readJson("applyzemResumeRecord", null);
    if (!record?.details) return;
    const d = record.details;
    const mapping = { name: "profileName", email: "profileEmail", phone: "profilePhone", location: "profileLocation", targetRole: "profileTargetRole", education: "profileEducation", experience: "profileExperience" };
    let filled = 0;
    for (const [key, id] of Object.entries(mapping)) {
      const input = byId(id);
      if (input && !input.value.trim() && d[key]) { input.value = d[key]; filled++; }
    }
    const skills = byId("profileSkills");
    if (skills && !skills.value.trim() && Array.isArray(d.skills) && d.skills.length) {
      skills.value = d.skills.join(", ");
      filled++;
    }
    const profileStatus = byId("profileStatus");
    if (profileStatus) profileStatus.textContent = "Resume details added to empty profile fields. Review them and press Save profile.";
    if (typeof window.go === "function") window.go("profileView");
    writeStatus(filled ? filled + " empty profile fields filled. Review and save your profile." : "Your profile fields already contain values. Nothing was overwritten.");
  }
  function init() {
    const view = byId("resumeView");
    if (!view || byId("resumeManager")) return;
    const card = document.createElement("section");
    card.id = "resumeManager";
    card.className = "card";
    card.style.marginTop = "14px";
    card.innerHTML = '<h4>Resume profile manager</h4><p class="muted">Keep a private record of your latest resume analysis and transfer detected details into My Profile. The original PDF/DOCX file is never uploaded. Extracted resume text is sent to the AI provider only if you separately give consent in the AI review.</p><p id="resumeManagerSummary" class="help" aria-live="polite"></p><div class="actions"><button class="btn secondary small" id="useResumeProfile" type="button">Use details in My Profile</button><button class="btn secondary small" id="removeResumeProfile" type="button">Remove saved analysis</button></div><p id="resumeManagerStatus" class="help" aria-live="polite"></p>';
    const result = byId("resumeResult");
    result?.insertAdjacentElement("afterend", card);
    byId("useResumeProfile").addEventListener("click", useProfile);
    byId("removeResumeProfile").addEventListener("click", () => {
      if (!window.confirm("Remove the saved resume analysis snapshot for this account on this device?")) return;
      localStorage.removeItem("applyzemResumeRecord");
      render();
      writeStatus("Saved resume analysis snapshot removed. Your profile details were not changed.");
    });
    render();
    if (result) {
      const observer = new MutationObserver(() => {
        if (!result.classList.contains("hidden") && !result.querySelector(".notice.warn") && result.querySelector(".score")) saveSnapshot();
      });
      observer.observe(result, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
