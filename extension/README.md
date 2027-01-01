# ApplyzeM browser assistant (experimental)

## Install in Chrome or Edge
1. Download or clone this repository.
2. Open `chrome://extensions` (Edge: `edge://extensions`).
3. Enable Developer mode.
4. Choose **Load unpacked** and select this repository's `extension` folder.
5. Open a public job listing, click the ApplyzeM extension icon, then **Save current job**.

## Current scope
- User-initiated page capture with basic platform-specific selectors for LinkedIn, Indeed, Naukri and Foundit; generic selectors for direct employer sites.
- Captures title, company, location, visible description and a detected application link when available.
- Duplicate URL protection and local saved-job storage.
- Export the queue as JSON and import it into ApplyzeM's Auto-Apply workspace.
- No broad host permissions, remote transfer, credential access, form filling or application submission.

## Limitations
Selectors vary by page version, region, login state and employer. A detected Apply link is only a link candidate; the user must inspect the destination. Direct company sites use generic selectors and may need manual correction. This is not bulk auto-apply. The extension does not log in, bypass CAPTCHAs, answer employer questions or submit applications.

## Privacy
Saved listing metadata stays in browser extension local storage. The active page is read only after the user clicks **Save current job**, using temporary `activeTab` permission.