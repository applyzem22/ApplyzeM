# ApplyzeM browser assistant (experimental)

## Install in Chrome or Edge
1. Download the **ApplyzeM-browser-assistant** artifact from the successful GitHub Actions run (or clone this repository).
2. Extract the ZIP to a folder.
3. Open `chrome://extensions` (Edge: `edge://extensions`).
4. Enable Developer mode.
5. Choose **Load unpacked** and select the extracted `extension` folder (if using the artifact ZIP, extract it first).
6. Open a public job listing or employer application form and click the ApplyzeM extension icon.

The repository now validates and packages this assistant in the **Browser Extension Package** workflow. This package is a sideloaded developer build, not a Chrome Web Store release.

## ATS capability audit
- Greenhouse, Lever and Ashby are detected as distinct ATS hosts. Their public APIs expose published job-posting data, not a candidate-facing application-submission API. The ATS submission endpoints documented for employers require employer credentials.
- Workday is detected separately, but its career-site job-list endpoint is not treated as a documented public candidate-submission API.
- The extension reports this distinction during form preparation. No ATS is labelled as automatically submitting until a permitted, tested candidate-side workflow exists.
- **LinkedIn**, **Indeed** and **Naukri** have separate host detection and label dictionaries for common contact fields.
- Foundit and generic employer forms use a conservative fallback adapter.
- The adapter fills only blank, visible, editable name, email, phone and location fields when labels or standard autocomplete attributes match.
- It reports which adapter was selected and leaves unmatched fields untouched.
- Before you leave the form, it reports visible required fields still empty and common blockers such as sign-in, CAPTCHA/security checks, work-authorization prompts and demographic questionnaires. These checks are advisory and can miss custom controls.
- It also inventories visible resume/file-upload controls (including accepted file types) and screening/choice fields so you can review what the employer asks. It never selects answers, attaches files or changes file inputs automatically.

## Queue and safety
- User-triggered listing capture, duplicate-protected local queue and JSON export.
- Applicant profile is entered by the user and stored locally.
- Existing values, passwords, hidden fields, file inputs, checkboxes, radio buttons, selects, consent controls and submit buttons are never changed or activated.
- The extension can trigger a visible employer form's native submit flow only after a separate explicit confirmation in the popup, and only when required fields and native validity checks pass. It pauses on login or CAPTCHA/security checks. The user must complete screening questions, consent choices and file uploads themselves. The website's own response must be checked; triggering submission is not proof of acceptance.\n- This guarded browser submit is experimental and not a universal ATS integration. Greenhouse, Lever and Ashby public job-feed APIs are not candidate submission APIs. Employer-site layouts and terms vary; no CAPTCHA, login, security or access control is bypassed.
- ApplyzeM's website continues to filter live jobs at the selected 70/75% match threshold and requires separate user permission for each suspicious listing before preparing it.

## Testing limits
Adapters are unit-testable for host selection and label maps, but live employer form layouts vary and authenticated application flows require real account sessions. A successful local code test does not prove a real application was submitted.

## Privacy
Applicant profile and saved job metadata remain in browser extension local storage. The extension reads the active page only after you click a button and uses temporary `activeTab` permission.
