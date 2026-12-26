import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

// 1. Verify AndroidApkReleaseModal redesigned UI & strict navigation-only behavior
{
  const code = readText('src/components/AndroidApkReleaseModal.tsx');
  assert.match(code, /isAndroidApk/);
  assert.match(code, /fetchLatestGithubRelease/);
  assert.match(code, /compareWithInstalledVersion/);
  assert.match(code, /getInstalledAppVersion/);
  assert.match(code, /variant="center"/);
  assert.match(code, /surface="glass"/);
  assert.match(code, /BrandMark/);
  assert.match(code, /Đã có phiên bản mới!/);
  assert.match(
    code,
    /Phiên bản mới đã sẵn sàng\. Hãy cập nhật để trải nghiệm những cải tiến mới nhất\./
  );
  assert.match(code, /Cập nhật ngay/);
  assert.match(code, /Để sau/);
  assert.match(code, /onNavigateToSettings/);
  assert.match(code, /sessionStorage/);

  // Must NOT display release notes or directly download APK
  assert.doesNotMatch(code, /releaseNotes/i);
  assert.doesNotMatch(code, /Nội dung thay đổi/i);
  assert.doesNotMatch(code, /startApkDownload/);
  assert.doesNotMatch(code, /window\.open/);
}

// 2. Verify App.tsx renders AndroidApkReleaseModal and routes Cập nhật ngay to Tab Cài đặt
{
  const appCode = readText('src/App.tsx');
  assert.match(appCode, /<AndroidApkReleaseModal[\s\S]*onNavigateToSettings/);
  assert.match(appCode, /setAboutSection\('apk'\)/);
  assert.match(appCode, /navigateToTab\('about'\)/);
}

console.log('ALL ANDROID APK RELEASE MODAL TESTS PASSED');
