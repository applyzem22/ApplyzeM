# ApplyzeM browser assistant (experimental)

## Install in Chrome or Edge
1. Download the **ApplyzeM-browser-assistant** artifact from the successful GitHub Actions run (or clone this repository).
2. Extract the ZIP to a folder.
3. Open `chrome://extensions` (Edge: `edge://extensions`).
4. Enable Developer mode.
5. Choose **Load unpacked** and select the extracted `extension` folder (if using the artifact ZIP, extract it first).
6. Open a public job listing or employer application form and click the ApplyzeM extension icon.

The repository now validates and packages this assistant in the **Browser Extension Package** workflow. This package is a sideloaded developer build, not a Chrome Web Store release.

## Three platform adapters
- **LinkedIn**, **Indeed** and **Naukri** have separate host detection and label dictionaries for common contact fields.
- Foundit and generic employer forms use a conservative fallback adapter.
- The adapter fills only blank, visible, editable name, email, phone and location fields when labels or standard autocomplete attributes match.
- It reports which adapter was selected and leaves unmatched fields untouched.
- Before you leave the form, it reports visible required fields still empty and common blockers such as sign-in, CAPTCHA/security checks, work-authorization prompts and demographic questionnaires. These checks are advisory and can miss custom controls.

## Queue and safety
- User-triggered listing capture, duplicate-protected local queue and JSON export.
- Applicant profile is entered by the user and stored locally.
- Existing values, passwords, hidden fields, file inputs, checkboxes, radio buttons, selects, consent controls and submit buttons are never changed or activated.
- The extension does not submit applications, log in, bypass CAPTCHAs, answer screening questions or claim an application was sent. Review the employer form and submit it yourself.
- ApplyzeM's website continues to filter live jobs at the selected 70/75% match threshold and requires separate user permission for each suspicious listing before preparing it.

## Testing limits
Adapters are unit-testable for host selection and label maps, but live employer form layouts vary and authenticated application flows require real account sessions. A successful local code test does not prove a real application was submitted.

## Privacy
Applicant profile and saved job metadata remain in browser extension local storage. The extension reads the active page only after you click a button and uses temporary `activeTab` permission.
