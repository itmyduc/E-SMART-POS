import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

// 1. Verify WebApkUpdatePopup component exists and follows design spec
{
  const popupCode = readText('src/components/WebApkUpdatePopup.tsx');
  assert.match(popupCode, /variant="center"/);
  assert.match(popupCode, /surface="glass"/);
  assert.match(popupCode, /ĐÃ CÓ PHIÊN BẢN MỚI!/);
  assert.match(popupCode, /Phiên bản mới đã sẵn sàng/);
  assert.match(popupCode, /Cập nhật ngay/);
  assert.match(popupCode, /Để sau/);
  assert.match(popupCode, /isNativeApk/);
  assert.match(popupCode, /updateAvailable/);
  assert.match(popupCode, /dismissedBanner/);
  assert.match(popupCode, /applyUpdate/);
}

// 2. Verify App.tsx renders WebApkUpdatePopup and has removed old banner
{
  const appCode = readText('src/App.tsx');
  assert.match(appCode, /<WebApkUpdatePopup \/>/);
  assert.doesNotMatch(appCode, /Đã có phiên bản WebAPK mới \(/);
}

console.log('ALL WEBAPK UPDATE POPUP TESTS PASSED');
