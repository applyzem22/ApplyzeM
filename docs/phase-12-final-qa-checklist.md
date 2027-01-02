# Phase 12 — Final QA, Android APK and launch readiness

## Scope
This phase prepares a release candidate and verifies the web and Android wrapper. It does not merge pull requests or deploy production. Those actions remain reserved for the user's explicit final approval after all phases are ready.

## Automated gates
- GitHub Actions runs the complete Node test suite with Node.js 20.
- Android wrapper compiles with JDK 17, Gradle 8.9 and Android SDK 35.
- The workflow builds an installable **debug QA APK**, verifies the file exists, prints its size and SHA-256, and uploads it as the `ApplyzeM-Android-QA-APK` artifact.
- A green CI result proves automated tests and APK compilation only. It does not prove the app works on every physical device or that employer/provider services are reachable.

## Android manual QA
Test on at least one physical Android device and one emulator:
1. Fresh install and first launch; splash screen exits after the page loads.
2. App opens the configured HTTPS ApplyzeM site and handles rotation/resume without a blank screen.
3. Sign up, sign in, sign out and account switching.
4. Resume PDF and DOCX picker opens and returns the selected file.
5. Back navigation, external links, keyboard, status/navigation bars and small-screen layout.
6. Saved jobs, tracker and profile remain isolated between two accounts.
7. Auto-Apply preserves the selected 70–75% matching threshold and requires individual consent for every suspicious listing.
8. Network loss/recovery and slow loading show a recoverable state rather than a permanently stuck splash screen.

## Web and security regression
- Run the full automated suite.
- Review authentication and account isolation, RLS, server-side identity checks, input validation, API error handling, dependency audit and secrets hygiene.
- Confirm the application never claims an employer submission succeeded without the user's confirmation and a recorded result.
- Confirm job matching and suspicious-job consent guardrails remain unchanged.

## Release signing and Play Store
The QA APK is signed with the standard Android debug key and is for testing only. It is **not** a Play Store release artifact. Public distribution requires a persistent private upload keystore, secure signing configuration, an Android App Bundle (AAB), Play Console app setup, store listing assets, privacy/data-safety declarations, content rating and internal testing. Never commit the keystore or passwords to Git.

## External service gates
Supabase production auth/RLS and Razorpay Test Mode checkout/webhook lifecycle require valid project/provider configuration. Tests that need real provider credentials cannot be marked passed using dummy values.

## Completion criteria
Phase 12 is complete only when automated CI is green, Android QA passes on real devices, all critical regressions are fixed, release signing and distribution requirements are satisfied, external-service checks are verified, and the user explicitly approves the final consolidated launch. No merge or production deployment is part of this phase work.
