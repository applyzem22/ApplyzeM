const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('Android wrapper uses the production HTTPS origin and safe web settings', () => {
  const activity = read('android/app/src/main/java/com/applyzem/app/MainActivity.java');
  assert.match(activity, /https:\/\/applyze-m\.vercel\.app\//);
  assert.match(activity, /MIXED_CONTENT_NEVER_ALLOW/);
  assert.match(activity, /setJavaScriptEnabled\(true\)/);
  assert.match(activity, /setDomStorageEnabled\(true\)/);
  assert.match(activity, /onShowFileChooser/);
});

test('Android manifest declares internet and disables cleartext traffic', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android\.permission\.INTERNET/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:exported="true"/);
});

test('Phase 12 workflow builds and uploads a QA debug APK without deploying', () => {
  const workflow = read('.github/workflows/phase-12-final-qa.yml');
  assert.match(workflow, /npm test/);
  assert.match(workflow, /assembleDebug/);
  assert.match(workflow, /ApplyzeM-Android-QA-APK/);
  assert.doesNotMatch(workflow, /vercel deploy|production deploy/i);
});

test('Phase 12 documentation distinguishes QA APK from Play Store release', () => {
  const docs = read('docs/phase-12-final-qa-checklist.md');
  assert.match(docs, /debug QA APK/);
  assert.match(docs, /not a Play Store release artifact/i);
  assert.match(docs, /explicit final approval/i);
});
