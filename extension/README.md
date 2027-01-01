# ApplyzeM browser assistant (experimental)

## Install in Chrome or Edge
1. Download or clone this repository.
2. Open `chrome://extensions` (Edge: `edge://extensions`).
3. Enable Developer mode.
4. Choose **Load unpacked** and select this repository's `extension` folder.
5. Open a public job listing and click the ApplyzeM extension icon, then **Save current job**.

## Current scope
- User-initiated capture of the active HTTP(S) job page.
- Basic platform identification for LinkedIn, Indeed, Naukri and Foundit; other sites are labelled direct.
- Duplicate URL protection and a local saved-job list in extension storage.
- No page-wide access permission, remote data transfer, credential access, form filling or submission.

## Not yet implemented
This is a safe capture foundation, not bulk auto-apply. Platform-specific form adapters, verified field mappings, user profile handoff, match scoring integration and end-to-end tests are still required. It does not log in, bypass CAPTCHAs, answer employer questions, or submit applications. Never treat a saved listing as an application.

## Privacy
Saved job metadata stays in the browser extension's local storage. The extension reads the active page only after the user clicks **Save current job** and uses the temporary `activeTab` permission.