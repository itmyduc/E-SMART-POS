import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  RELEASE_BADGE_STORAGE_KEY,
  buildReleaseEntriesFromLatest,
  createReleaseBadgeStore,
  findNewestEligibleReleaseId,
  getCanonicalReleaseId,
  type StorageLike,
} from '../src/utils/releaseBadgeStore';
import type {
  GithubLatestReleaseInfo,
  InstalledAppVersion,
} from '../src/utils/githubReleases';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeLatestRelease(
  releases: Array<{
    id: number;
    tagName: string;
    versionName: string;
    versionCode: number;
  }>
): GithubLatestReleaseInfo {
  const newest = releases[0];
  return {
    repository: 'itmyduc/E-SMART-POS',
    repositorySource: 'github-direct',
    isPrivateRepo: false,
    tagName: newest.tagName,
    releaseName: `Release ${newest.tagName}`,
    versionName: newest.versionName,
    versionCode: newest.versionCode,
    publishedAt: '2026-12-25T10:00:00.000Z',
    releaseNotes: 'Test notes',
    prerelease: false,
    hasAssets: true,
    apkAsset: {
      id: 9001,
      name: 'e-smart-pos-release.apk',
      size: 4620383,
      updatedAt: '2026-12-25T10:00:00.000Z',
      contentType: 'application/vnd.android.package-archive',
      directAssetUrl: 'https://github.com/itmyduc/E-SMART-POS/releases/download/test/e-smart-pos-release.apk',
      githubBrowserDownloadUrl: 'https://github.com/itmyduc/E-SMART-POS/releases/download/test/e-smart-pos-release.apk',
      proxyDownloadUrl: null,
    },
    apkSha256: null,
    certSha256: null,
    keyAlgorithm: null,
    signerDn: null,
    recentReleases: releases.map((r) => ({
      id: r.id,
      tagName: r.tagName,
      releaseName: `Release ${r.tagName}`,
      versionName: r.versionName,
      versionCode: r.versionCode,
      publishedAt: '2026-12-25T10:00:00.000Z',
      prerelease: false,
      apkName: 'e-smart-pos-release.apk',
      apkSize: 4620383,
      directAssetUrl: 'https://github.com/itmyduc/E-SMART-POS/releases/download/test/e-smart-pos-release.apk',
    })),
    syncedAt: '2026-12-25T10:00:00.000Z',
  };
}

interface CaseResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  detail: string;
}

const results: CaseResult[] = [];

function runCase(id: string, name: string, fn: () => string) {
  try {
    const detail = fn();
    results.push({ id, name, status: 'PASS', detail });
  } catch (err) {
    results.push({
      id,
      name,
      status: 'FAIL',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

const INSTALLED_V2515: InstalledAppVersion = {
  versionName: '2.5.15',
  versionCode: 26,
};

// TC01 - Phát hiện phiên bản mới
runCase('TC01', 'Phát hiện phiên bản mới & chỉ hiển thị NEW cho bản mới nhất', () => {
  const storage = new MemoryStorage();
  const store = createReleaseBadgeStore(storage);
  const latest = makeLatestRelease([
    { id: 102, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
    { id: 101, tagName: 'v2.5.15', versionName: '2.5.15', versionCode: 26 },
    { id: 100, tagName: 'v2.5.14', versionName: '2.5.14', versionCode: 25 },
  ]);
  const entries = buildReleaseEntriesFromLatest(latest);
  const newestId = findNewestEligibleReleaseId(entries, INSTALLED_V2515);

  const b102 = store.resolveBadge(entries[0], INSTALLED_V2515, newestId);
  const b101 = store.resolveBadge(entries[1], INSTALLED_V2515, newestId);
  const b100 = store.resolveBadge(entries[2], INSTALLED_V2515, newestId);

  assert.equal(b102.state, 'new');
  assert.equal(b102.isPulseActive, true);
  assert.equal(b101.state, 'idle');
  assert.equal(b101.isPulseActive, false);
  assert.equal(b100.state, 'idle');
  assert.equal(b100.isPulseActive, false);

  return 'v2.5.16 (id:102) => state=new, pulse=true; v2.5.15 & v2.5.14 => idle, pulse=false';
});

// TC02 - Người dùng chưa xem phiên bản mới
runCase('TC02', 'Chưa xem phiên bản mới: giữ NEW & Pulse sau khi khởi động lại', () => {
  const storage = new MemoryStorage();
  const latest = makeLatestRelease([
    { id: 201, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const entries = buildReleaseEntriesFromLatest(latest);
  const newestId = findNewestEligibleReleaseId(entries, INSTALLED_V2515);

  const storeFirstSession = createReleaseBadgeStore(storage);
  assert.equal(
    storeFirstSession.resolveBadge(entries[0], INSTALLED_V2515, newestId).state,
    'new'
  );

  // Restart app instance sharing same persistent storage
  const storeSecondSession = createReleaseBadgeStore(storage);
  const afterRestart = storeSecondSession.resolveBadge(entries[0], INSTALLED_V2515, newestId);
  assert.equal(afterRestart.state, 'new');
  assert.equal(afterRestart.isPulseActive, true);
  assert.equal(afterRestart.isViewed, false);

  return 'Sau khi tạo lại store từ storage, v2.5.16 (id:201) vẫn state=new, pulse=true';
});

// TC03 - Người dùng đã xem phiên bản mới (CRITICAL)
runCase('TC03', 'Đã xem phiên bản mới: lưu Release ID & không hiện lại NEW sau restart', () => {
  const storage = new MemoryStorage();
  const latest = makeLatestRelease([
    { id: 301, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const entries = buildReleaseEntriesFromLatest(latest);
  const newestId = findNewestEligibleReleaseId(entries, INSTALLED_V2515);
  const relId = getCanonicalReleaseId(entries[0]);

  const store1 = createReleaseBadgeStore(storage);
  assert.equal(store1.resolveBadge(entries[0], INSTALLED_V2515, newestId).state, 'new');

  store1.markViewed(relId);
  const afterView = store1.resolveBadge(entries[0], INSTALLED_V2515, newestId);
  assert.equal(afterView.state, 'viewed');
  assert.equal(afterView.isPulseActive, false);
  assert.equal(afterView.isViewed, true);

  // Verify persisted JSON contains exact Release ID
  const raw = storage.getItem(RELEASE_BADGE_STORAGE_KEY);
  assert.ok(raw, 'localStorage payload must exist');
  const persisted = JSON.parse(raw!) as { viewedReleaseIds: string[] };
  assert.ok(persisted.viewedReleaseIds.includes(relId));

  // Simulate full exit & restart + reload release list
  const store2 = createReleaseBadgeStore(storage);
  const reloadedEntries = buildReleaseEntriesFromLatest(
    makeLatestRelease([
      { id: 301, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
    ])
  );
  const reloadedNewestId = findNewestEligibleReleaseId(reloadedEntries, INSTALLED_V2515);
  const afterRestart = store2.resolveBadge(
    reloadedEntries[0],
    INSTALLED_V2515,
    reloadedNewestId
  );
  assert.equal(afterRestart.state, 'viewed');
  assert.equal(afterRestart.isPulseActive, false);

  return `Release ID ${relId} lưu bền vững, restart & reload vẫn state=viewed (không tái xuất hiện NEW)`;
});

// TC04 - Bắt đầu tải APK (no overlap between NEW and Downloading)
runCase('TC04', 'Bắt đầu tải APK: chuyển NEW -> downloading, không chồng lấn', () => {
  const storage = new MemoryStorage();
  const store = createReleaseBadgeStore(storage);
  const latest = makeLatestRelease([
    { id: 401, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const entries = buildReleaseEntriesFromLatest(latest);
  const newestId = findNewestEligibleReleaseId(entries, INSTALLED_V2515);
  const relId = getCanonicalReleaseId(entries[0]);

  assert.equal(store.resolveBadge(entries[0], INSTALLED_V2515, newestId).state, 'new');
  store.setDownloadState(relId, 'downloading', 'Đang tải...');

  const during = store.resolveBadge(entries[0], INSTALLED_V2515, newestId);
  assert.equal(during.state, 'downloading');
  assert.equal(during.isPulseActive, false);
  assert.notEqual(during.state, 'new');

  return 'state chuyển độc quyền new -> downloading, pulse=false';
});

// TC05 - Tải APK thành công
runCase('TC05', 'Tải APK thành công: chuyển sang success, dừng NEW & Loading', () => {
  const storage = new MemoryStorage();
  const store = createReleaseBadgeStore(storage);
  const latest = makeLatestRelease([
    { id: 501, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const entries = buildReleaseEntriesFromLatest(latest);
  const newestId = findNewestEligibleReleaseId(entries, INSTALLED_V2515);
  const relId = getCanonicalReleaseId(entries[0]);

  store.setDownloadState(relId, 'downloading');
  store.setDownloadState(relId, 'success', 'Hoàn tất');

  const done = store.resolveBadge(entries[0], INSTALLED_V2515, newestId);
  assert.equal(done.state, 'success');
  assert.equal(done.isPulseActive, false);
  assert.equal(done.isViewed, true);

  // Restart retains success (no NEW / Loading)
  const storeRestart = createReleaseBadgeStore(storage);
  const afterRestart = storeRestart.resolveBadge(entries[0], INSTALLED_V2515, newestId);
  assert.equal(afterRestart.state, 'success');
  assert.equal(afterRestart.isPulseActive, false);

  return 'state=success, pulse=false, persistent sau restart';
});

// TC06 - Tải APK thất bại
runCase('TC06', 'Tải APK thất bại: error/retry, không giả success, giữ cờ NEW chưa xem', () => {
  const storage = new MemoryStorage();
  const store = createReleaseBadgeStore(storage);
  const latest = makeLatestRelease([
    { id: 601, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const entries = buildReleaseEntriesFromLatest(latest);
  const newestId = findNewestEligibleReleaseId(entries, INSTALLED_V2515);
  const relId = getCanonicalReleaseId(entries[0]);

  store.setDownloadState(relId, 'downloading');
  store.setDownloadState(relId, 'error', 'Mất kết nối Internet');

  const failed = store.resolveBadge(entries[0], INSTALLED_V2515, newestId);
  assert.equal(failed.state, 'error');
  assert.notEqual(failed.state, 'success');
  assert.equal(failed.isViewed, false);
  assert.equal(failed.preservesUnviewedNew, true);
  assert.equal(failed.errorMessage, 'Mất kết nối Internet');

  // If user retries later or resets error after cancelling -> unviewed NEW is restored
  store.setDownloadState(relId, 'idle');
  assert.equal(store.resolveBadge(entries[0], INSTALLED_V2515, newestId).state, 'new');

  // Retry succeeds
  store.setDownloadState(relId, 'downloading');
  store.setDownloadState(relId, 'success');
  assert.equal(store.resolveBadge(entries[0], INSTALLED_V2515, newestId).state, 'success');

  return 'state=error, preservesUnviewedNew=true, không mask thành success, hỗ trợ thử lại';
});

// TC07 - Xuất hiện phiên bản mới hơn (CRITICAL)
runCase('TC07', 'Đã xem V1.0 rồi phát hành V1.1: V1.0 giữ viewed, V1.1 hiện NEW', () => {
  const storage = new MemoryStorage();
  const installedV09: InstalledAppVersion = { versionName: '0.9.0', versionCode: 9 };

  // Session 1: V1.0 published and viewed
  const store1 = createReleaseBadgeStore(storage);
  const relV10 = makeLatestRelease([
    { id: 700, tagName: 'v1.0.0', versionName: '1.0.0', versionCode: 10 },
  ]);
  const e1 = buildReleaseEntriesFromLatest(relV10);
  const n1 = findNewestEligibleReleaseId(e1, installedV09);
  assert.equal(store1.resolveBadge(e1[0], installedV09, n1).state, 'new');
  store1.markViewed(getCanonicalReleaseId(e1[0]));
  assert.equal(store1.resolveBadge(e1[0], installedV09, n1).state, 'viewed');

  // Session 2: V1.1 released alongside V1.0
  const store2 = createReleaseBadgeStore(storage);
  const relV11 = makeLatestRelease([
    { id: 701, tagName: 'v1.1.0', versionName: '1.1.0', versionCode: 11 },
    { id: 700, tagName: 'v1.0.0', versionName: '1.0.0', versionCode: 10 },
  ]);
  const e2 = buildReleaseEntriesFromLatest(relV11);
  const n2 = findNewestEligibleReleaseId(e2, installedV09);

  const badgeV11 = store2.resolveBadge(e2[0], installedV09, n2);
  const badgeV10 = store2.resolveBadge(e2[1], installedV09, n2);

  assert.equal(badgeV11.state, 'new');
  assert.equal(badgeV11.isPulseActive, true);
  assert.equal(badgeV10.state, 'viewed');
  assert.equal(badgeV10.isPulseActive, false);
  assert.notEqual(badgeV11.releaseId, badgeV10.releaseId);

  return 'V1.0 (id:700) giữ viewed (pulse=false); V1.1 (id:701) hiện NEW (pulse=true)';
});

// TC08 - Không có phiên bản mới
runCase('TC08', 'Không có phiên bản mới hoặc đang dùng bản mới nhất: không hiện NEW', () => {
  const storage = new MemoryStorage();
  const store = createReleaseBadgeStore(storage);

  // Empty release list
  assert.equal(findNewestEligibleReleaseId([], INSTALLED_V2515), null);

  // Same version as installed
  const latestSame = makeLatestRelease([
    { id: 800, tagName: 'v2.5.15', versionName: '2.5.15', versionCode: 26 },
  ]);
  const entries = buildReleaseEntriesFromLatest(latestSame);
  const newestId = findNewestEligibleReleaseId(entries, INSTALLED_V2515);
  assert.equal(newestId, null);

  const badge = store.resolveBadge(entries[0], INSTALLED_V2515, newestId);
  assert.equal(badge.state, 'idle');
  assert.equal(badge.isPulseActive, false);

  return 'newestEligibleReleaseId=null, state=idle, pulse=false';
});

// TC09 - Đồng bộ Lịch sử phiên bản và Tải lại (CRITICAL)
runCase('TC09', 'Đồng bộ hai chiều Lịch sử phiên bản <-> Tải lại theo cùng Release ID', () => {
  const storage = new MemoryStorage();
  const store = createReleaseBadgeStore(storage);
  let notifications = 0;
  const unsub = store.subscribe(() => {
    notifications += 1;
  });

  const latest = makeLatestRelease([
    { id: 901, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const historyEntries = buildReleaseEntriesFromLatest(latest);
  const newestId = findNewestEligibleReleaseId(historyEntries, INSTALLED_V2515);

  const historyRef = historyEntries[0];
  const redownloadRef = {
    repository: latest.repository,
    id: latest.recentReleases![0].id,
    tagName: latest.tagName,
    versionName: latest.versionName,
    versionCode: latest.versionCode,
  };

  assert.equal(getCanonicalReleaseId(historyRef), getCanonicalReleaseId(redownloadRef));

  const expectBoth = (expected: string) => {
    const h = store.resolveBadge(historyRef, INSTALLED_V2515, newestId);
    const r = store.resolveBadge(redownloadRef, INSTALLED_V2515, newestId);
    assert.equal(h.state, expected);
    assert.equal(r.state, expected);
    assert.equal(h.releaseId, r.releaseId);
  };

  // Start NEW in both
  expectBoth('new');
  // View from History -> Re-download becomes viewed immediately
  store.markViewed(getCanonicalReleaseId(historyRef));
  expectBoth('viewed');
  // Download starts from Re-download -> History becomes downloading
  store.setDownloadState(getCanonicalReleaseId(redownloadRef), 'downloading');
  expectBoth('downloading');
  // Download fails -> both show error
  store.setDownloadState(getCanonicalReleaseId(redownloadRef), 'error', 'Timeout');
  expectBoth('error');
  // Download succeeds -> both show success
  store.setDownloadState(getCanonicalReleaseId(historyRef), 'success');
  expectBoth('success');
  unsub();

  assert.ok(notifications >= 4, 'Must notify subscribers on every transition');
  return `Cùng Release ID (${getCanonicalReleaseId(historyRef)}) đồng bộ new -> viewed -> downloading -> error -> success (${notifications} events)`;
});

// TC10 - Đóng và mở lại ứng dụng
runCase('TC10', 'Đóng & mở lại ứng dụng: khôi phục chính xác trạng thái NEW/Viewed', () => {
  const storage = new MemoryStorage();
  const s1 = createReleaseBadgeStore(storage);
  const rel = makeLatestRelease([
    { id: 1002, tagName: 'v2.5.17', versionName: '2.5.17', versionCode: 28 },
    { id: 1001, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const e = buildReleaseEntriesFromLatest(rel);
  const newestId = findNewestEligibleReleaseId(e, INSTALLED_V2515);

  s1.markViewed(getCanonicalReleaseId(e[1]));
  const beforeClose = {
    v17: s1.resolveBadge(e[0], INSTALLED_V2515, newestId).state,
    v16: s1.resolveBadge(e[1], INSTALLED_V2515, newestId).state,
  };

  // Cold restart
  const s2 = createReleaseBadgeStore(storage);
  const afterReopen = {
    v17: s2.resolveBadge(e[0], INSTALLED_V2515, newestId).state,
    v16: s2.resolveBadge(e[1], INSTALLED_V2515, newestId).state,
  };

  assert.deepEqual(afterReopen, beforeClose);
  assert.equal(afterReopen.v17, 'new');
  assert.equal(afterReopen.v16, 'viewed');

  return 'Cold restart giữ nguyên v2.5.17=new, v2.5.16=viewed, không phát sinh dữ liệu sai';
});

// TC11 - Mất mạng và khôi phục kết nối
runCase('TC11', 'Mất mạng & khôi phục: không sinh NEW giả, giữ viewed, đồng bộ khi online lại', () => {
  const storage = new MemoryStorage();
  const store = createReleaseBadgeStore(storage);
  const v16 = makeLatestRelease([
    { id: 1101, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const e1 = buildReleaseEntriesFromLatest(v16);
  const n1 = findNewestEligibleReleaseId(e1, INSTALLED_V2515);
  store.markViewed(getCanonicalReleaseId(e1[0]));

  // Go offline with error
  store.setNetworkState(true, 'Network offline');
  assert.equal(store.getSnapshot().isOffline, true);
  assert.equal(store.resolveBadge(e1[0], INSTALLED_V2515, n1).state, 'viewed');

  // Reconnect with same data -> still viewed, no fake NEW
  store.setNetworkState(false, null);
  assert.equal(store.getSnapshot().isOffline, false);
  assert.equal(store.resolveBadge(e1[0], INSTALLED_V2515, n1).state, 'viewed');

  // Reconnect with genuinely newer release -> v17 shows NEW, v16 stays viewed
  const v17 = makeLatestRelease([
    { id: 1102, tagName: 'v2.5.17', versionName: '2.5.17', versionCode: 28 },
    { id: 1101, tagName: 'v2.5.16', versionName: '2.5.16', versionCode: 27 },
  ]);
  const e2 = buildReleaseEntriesFromLatest(v17);
  const n2 = findNewestEligibleReleaseId(e2, INSTALLED_V2515);
  assert.equal(store.resolveBadge(e2[0], INSTALLED_V2515, n2).state, 'new');
  assert.equal(store.resolveBadge(e2[1], INSTALLED_V2515, n2).state, 'viewed');

  return 'Offline giữ viewed (không NEW giả); online lại cập nhật chính xác v2.5.17=new, v2.5.16=viewed';
});

// TC12 - Kiểm tra cấu trúc CSS, icon vuông & prefers-reduced-motion (phần tự động)
runCase('TC12', 'CSS Pulse compositor-only, icon vuông & prefers-reduced-motion (static check)', () => {
  const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
  const iconSrc = fs.readFileSync(
    path.resolve('src/components/ReleaseStatusIcon.tsx'),
    'utf8'
  );
  const panelSrc = fs.readFileSync(
    path.resolve('src/components/ApkSetupPanel.tsx'),
    'utf8'
  );

  assert.match(css, /@keyframes apkNewBadgePulse/, 'Missing apkNewBadgePulse keyframes');
  assert.match(css, /\.apk-new-pulse\s*\{[\s\S]*will-change:\s*transform,\s*opacity/, 'Pulse must use compositor properties');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.apk-new-pulse[\s\S]*animation:\s*none\s*!important/, 'Must respect prefers-reduced-motion');
  assert.match(iconSrc, /sizeClass\s*=\s*'w-8 h-8'/, 'Default NEW icon must be square (w-8 h-8)');
  assert.match(iconSrc, /apk-new-pulse/, 'NEW state must apply .apk-new-pulse class');
  assert.match(panelSrc, /data-history-release-id=/, 'History area must bind releaseId');
  assert.match(panelSrc, /data-redownload-release-id=/, 'Re-download area must bind releaseId');

  // Verify no heavy layout animations inside apkNewBadgePulse block
  const pulseBlock = css.match(/@keyframes apkNewBadgePulse\s*\{([\s\S]*?)\n\}/)?.[1] || '';
  assert.ok(!/(width|height|margin|padding|top|left)\s*:/.test(pulseBlock), 'Pulse must not animate layout geometry');

  return 'Đã kiểm tra static CSS & component (compositor-only transform/opacity, w-8 h-8, reduced-motion). Lưu ý: kiểm tra FPS/RAM/cuộn thực tế trên Android WebView vẫn cần thiết bị thật.';
});

// Print summary table
let passed = 0;
let failed = 0;
console.log('=== RELEASE NEW BADGE AUTOMATED TEST SUITE (TC01-TC12) ===');
for (const r of results) {
  if (r.status === 'PASS') passed += 1;
  else failed += 1;
  console.log(`[${r.status}] ${r.id} - ${r.name}: ${r.detail}`);
}
console.log(`=== TOTAL: ${results.length} | PASS: ${passed} | FAIL: ${failed} ===`);

if (failed > 0) {
  process.exit(1);
}
