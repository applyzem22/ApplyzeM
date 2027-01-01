# ApplyzeM Android APK

This Android wrapper loads the existing ApplyzeM web app at https://applyze-m.vercel.app/.

## Build
The GitHub Actions workflow `.github/workflows/android-apk.yml` builds a debug APK on pushes to Android project files or via manual workflow dispatch. Download the `ApplyzeM-debug-apk` artifact from the successful Actions run.

Package: `com.applyzem.app`
Minimum Android: 6.0 (API 23)
