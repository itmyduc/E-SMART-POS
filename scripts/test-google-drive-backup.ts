import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  GOOGLE_DRIVE_FILE_SCOPE,
  clearCachedAccessToken,
  getInMemoryDriveAccessToken,
  setInMemoryDriveAccessToken,
} from '../src/utils/googleDriveAuth';
import {
  DRIVE_APP_FOLDER_NAME,
  DriveApiError,
  buildDriveBackupListQuery,
  buildDriveFolderQuery,
  buildMultipartUploadPayload,
  escapeDriveQueryLiteral,
  mapDriveHttpError,
} from '../src/utils/googleDriveBackup';
import {
  DEFAULT_BACKUP_SETTINGS,
  loadBackupSettings,
  saveBackupSettings,
} from '../src/utils/backupManager';

const ROOT = process.cwd();

// Mock minimal browser globals cleanly
const storageData = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  get length() {
    return storageData.size;
  },
  clear() {
    storageData.clear();
  },
  getItem(key: string) {
    return storageData.has(key) ? storageData.get(key)! : null;
  },
  key(idx: number) {
    return Array.from(storageData.keys())[idx] ?? null;
  },
  removeItem(key: string) {
    storageData.delete(key);
  },
  setItem(key: string, val: string) {
    storageData.set(key, String(val));
  },
};

console.log('1. Checking minimal OAuth scope & in-memory token isolation...');
assert.equal(
  GOOGLE_DRIVE_FILE_SCOPE,
  'https://www.googleapis.com/auth/drive.file',
  'OAuth scope must stay strictly scoped to drive.file'
);

setInMemoryDriveAccessToken('ya29.test-ephemeral-token-value');
assert.equal(getInMemoryDriveAccessToken(), 'ya29.test-ephemeral-token-value');

// Ensure backup settings persistence NEVER leaks OAuth access tokens to localStorage
saveBackupSettings({
  ...DEFAULT_BACKUP_SETTINGS,
  googleDriveAutoBackup: true,
  driveAccountEmail: 'driver@example.com',
  driveFolderId: 'folder_123',
});
const persistedRaw = storageData.get('xanhsm_pos_backup_settings_v1') || '';
assert.ok(!persistedRaw.includes('ya29.test-ephemeral-token-value'));
assert.ok(!persistedRaw.toLowerCase().includes('accesstoken'));
const reloaded = loadBackupSettings();
assert.equal(reloaded.googleDriveAutoBackup, true);
assert.equal(reloaded.driveAccountEmail, 'driver@example.com');
assert.equal(reloaded.driveFolderId, 'folder_123');

console.log('2. Checking Drive API v3 query escaping & multipart payload...');
assert.equal(escapeDriveQueryLiteral("O'Reilly\\Test"), "O\\'Reilly\\\\Test");
const folderQuery = buildDriveFolderQuery(DRIVE_APP_FOLDER_NAME);
assert.ok(folderQuery.includes("mimeType = 'application/vnd.google-apps.folder'"));
assert.ok(folderQuery.includes("name = 'E-SMART POS'"));
assert.ok(folderQuery.includes('trashed = false'));

const listQuery = buildDriveBackupListQuery("folder_'abc");
assert.ok(listQuery.includes("'folder_\\'abc' in parents"));
assert.ok(listQuery.includes("name contains '.json'"));

const mp = buildMultipartUploadPayload(
  { name: 'backup_2026.json', parents: ['fld1'] },
  '{"ok":true}',
  'application/json; charset=UTF-8'
);
assert.ok(mp.multipartContentType.startsWith('multipart/related; boundary='));
assert.ok(mp.body instanceof Blob);

console.log('3. Checking HTTP 401 token invalidation & error translations...');
const err401 = mapDriveHttpError(401, '{"error":{"code":401}}');
assert.ok(err401 instanceof DriveApiError);
assert.equal(err401.errorCode, 'UNAUTHORIZED');
assert.equal(
  getInMemoryDriveAccessToken(),
  null,
  'HTTP 401 must immediately purge in-memory OAuth token'
);

const errQuota = mapDriveHttpError(403, '{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}');
assert.equal(errQuota.errorCode, 'QUOTA_EXCEEDED');
assert.ok(errQuota.message.includes('Dung lượng Google Drive'));

clearCachedAccessToken();

console.log('4. Checking Android APK bridge parity & deep-link return manifest...');
const apkMain = fs.readFileSync(
  path.join(ROOT, 'android-apk/java/com/esmartpos/app/MainActivity.java'),
  'utf8'
);
const capMain = fs.readFileSync(
  path.join(
    ROOT,
    'android/app/src/main/java/com/esmartpos/app/MainActivity.java'
  ),
  'utf8'
);
assert.equal(apkMain, capMain, 'MainActivity.java must match identically across android-apk/ and android/');
assert.ok(apkMain.includes('startGoogleDriveOAuth'));
assert.ok(apkMain.includes('127.0.0.1'));
assert.ok(apkMain.includes('serveOAuthLoopbackClient'));
assert.ok(apkMain.includes('esmartpos'));
assert.ok(apkMain.includes('oauth-complete'));

const apkManifest = fs.readFileSync(
  path.join(ROOT, 'android-apk/AndroidManifest.xml'),
  'utf8'
);
const capManifest = fs.readFileSync(
  path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'),
  'utf8'
);
for (const manifest of [apkManifest, capManifest]) {
  assert.ok(manifest.includes('android:scheme="esmartpos"'));
  assert.ok(manifest.includes('android:host="oauth-complete"'));
  assert.ok(manifest.includes('com.android.chrome'));
}

console.log('5. Checking UI components presence & untouched schedule controls...');
const panelSource = fs.readFileSync(
  path.join(ROOT, 'src/components/BackupRestorePanel.tsx'),
  'utf8'
);
assert.ok(panelSource.includes('<GoogleDriveBackupSection'));
assert.ok(panelSource.includes('Chu kỳ & Số bản lưu giữ'));
assert.ok(!panelSource.includes('window.confirm('));
assert.ok(!panelSource.includes('window.alert('));

const driveSectionSource = fs.readFileSync(
  path.join(ROOT, 'src/components/GoogleDriveBackupSection.tsx'),
  'utf8'
);
assert.ok(driveSectionSource.includes('IconGoogleDrive'));
assert.ok(driveSectionSource.includes('Đăng nhập với Google'));
assert.ok(driveSectionSource.includes('notify.confirm'));

console.log('ALL GOOGLE DRIVE BACKUP CHECKS PASSED');
