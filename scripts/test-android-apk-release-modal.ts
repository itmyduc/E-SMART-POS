import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

// 1. Verify AndroidApkReleaseModal component exists and adheres to requirements
{
  const code = readText('src/components/AndroidApkReleaseModal.tsx');
  assert.match(code, /isAndroidApk/);
  assert.match(code, /fetchLatestGithubRelease/);
  assert.match(code, /variant="center"/);
  assert.match(code, /surface="glass"/);
  assert.match(code, /ĐÃ CÓ PHIÊN BẢN MỚI!/);
  assert.match(code, /Cập nhật ngay/);
  assert.match(code, /Để sau/);
  assert.match(code, /startApkDownload/);
  assert.match(code, /sessionStorage/);
}

// 2. Verify App.tsx renders AndroidApkReleaseModal
{
  const appCode = readText('src/App.tsx');
  assert.match(appCode, /<AndroidApkReleaseModal \/>/);
}

console.log('ALL ANDROID APK RELEASE MODAL TESTS PASSED');
