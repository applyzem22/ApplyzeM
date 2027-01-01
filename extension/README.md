# ApplyzeM browser assistant (experimental)

## Install in Chrome or Edge
1. Download or clone this repository.
2. Open `chrome://extensions` (Edge: `edge://extensions`).
3. Enable Developer mode.
4. Choose **Load unpacked** and select this repository's `extension` folder.
5. Open a public job listing or employer application form and click the ApplyzeM extension icon.

## Three platform adapters
- **LinkedIn**, **Indeed** and **Naukri** have separate host detection and label dictionaries for common contact fields.
- Foundit and generic employer forms use a conservative fallback adapter.
- The adapter fills only blank, visible, editable name, email, phone and location fields when labels or standard autocomplete attributes match.
- It reports which adapter was selected and leaves unmatched fields untouched.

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
