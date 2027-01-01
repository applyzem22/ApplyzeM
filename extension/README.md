# ApplyzeM browser assistant (experimental)

## Install in Chrome or Edge
1. Download or clone this repository.
2. Open `chrome://extensions` (Edge: `edge://extensions`).
3. Enable Developer mode.
4. Choose **Load unpacked** and select this repository's `extension` folder.
5. Open a public job listing and click the ApplyzeM extension icon.

## Features
- User-triggered listing capture for LinkedIn, Indeed, Naukri, Foundit and generic employer pages.
- Local duplicate-protected saved-job queue and JSON export for the ApplyzeM dashboard.
- A locally stored, user-entered applicant profile (name, email, phone and location).
- User-triggered form preparation that fills only blank, visible, editable basic contact fields with clear matching labels or standard autocomplete attributes.
- Existing values, passwords, hidden fields, files, checkboxes, radio buttons, selects, consent controls and submit buttons are never changed or activated.

## Important limits
This is assisted form preparation, not automatic application submission. It does not submit applications. Review all inserted values and employer questions yourself. It does not infer work history, education, salary, work authorization, demographic answers or screening responses. It does not log in, bypass CAPTCHAs or security checks, click Apply/Submit, or claim an application was sent. Platform layouts and labels vary; unmatched fields are left untouched.

## Privacy
Applicant profile and saved job metadata remain in browser extension local storage. The extension reads the active page only after you click a button and uses temporary `activeTab` permission.