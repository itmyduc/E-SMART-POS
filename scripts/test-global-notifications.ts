import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildNotificationDedupeKey,
  resolveDefaultsByKind,
} from '../src/components/ui/AppNotificationProvider';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('resolveDefaultsByKind returns Vietnamese labels & semantic tones for all 4 core types + info', () => {
  const success = resolveDefaultsByKind('success');
  assert.equal(success.defaultTitle, 'Thành công!');
  assert.equal(success.defaultIconTone, 'emerald');
  assert.equal(success.defaultConfirmLabel, 'Đã hiểu');

  const confirm = resolveDefaultsByKind('confirm');
  assert.equal(confirm.defaultTitle, 'Xác nhận thao tác');
  assert.equal(confirm.defaultIconTone, 'brand');
  assert.equal(confirm.defaultCancelLabel, 'Hủy');
  assert.equal(confirm.defaultConfirmLabel, 'Xác nhận');

  const confirmDanger = resolveDefaultsByKind('confirm', 'danger');
  assert.equal(confirmDanger.defaultIconTone, 'red');
  assert.equal(confirmDanger.defaultButtonTone, 'danger');

  const warning = resolveDefaultsByKind('warning');
  assert.equal(warning.defaultTitle, 'Cảnh báo');
  assert.equal(warning.defaultIconTone, 'amber');
  assert.equal(warning.defaultCancelLabel, 'Quay lại');
  assert.equal(warning.defaultConfirmLabel, 'Tiếp tục');

  const error = resolveDefaultsByKind('error');
  assert.equal(error.defaultTitle, 'Không thể thực hiện');
  assert.equal(error.defaultIconTone, 'red');
  assert.equal(error.defaultCancelLabel, 'Đóng');
  assert.equal(error.defaultConfirmLabel, 'Thử lại');
});

test('buildNotificationDedupeKey prevents duplicate/overlapping popups for identical actions', () => {
  const explicit = buildNotificationDedupeKey('success', 'Đã bật', 'Msg', 'auto-backup-toggle');
  assert.equal(explicit, 'success:auto-backup-toggle');

  const derived1 = buildNotificationDedupeKey('error', 'Lỗi in', 'Không tìm thấy máy in');
  const derived2 = buildNotificationDedupeKey('error', ' Lỗi in ', 'Không tìm thấy máy in ');
  assert.equal(derived1, derived2);
  assert.notEqual(
    derived1,
    buildNotificationDedupeKey('warning', 'Lỗi in', 'Không tìm thấy máy in')
  );
});

test('AppIcons exports CloudCheck, CloudOff, DatabaseBackup, FileExport, FolderCheck', () => {
  const iconsSource = fs.readFileSync(path.resolve('src/components/AppIcons.tsx'), 'utf8');
  for (const symbol of [
    'IconCloudCheck',
    'IconCloudOff',
    'IconDatabaseBackup',
    'IconFileExport',
    'IconFolderCheck',
  ]) {
    assert.ok(iconsSource.includes(`export const ${symbol}`), `AppIcons must export ${symbol}`);
  }
});

test('Auto-backup toggle shows centered IconCloudCheck / IconCloudOff modal with "Đã hiểu"', () => {
  const backupPanel = fs.readFileSync(
    path.resolve('src/components/BackupRestorePanel.tsx'),
    'utf8'
  );
  assert.ok(backupPanel.includes('useAppNotify'));
  assert.ok(backupPanel.includes("title: 'Đã bật sao lưu tự động'"));
  assert.ok(
    backupPanel.includes('E-SMART POS sẽ tự động sao lưu dữ liệu theo chu kỳ bạn đã thiết lập.')
  );
  assert.ok(backupPanel.includes("acknowledgeLabel: 'Đã hiểu'"));
  assert.ok(backupPanel.includes('<IconCloudCheck'));
  assert.ok(backupPanel.includes('<IconCloudOff'));
  assert.ok(backupPanel.includes('<IconDatabaseBackup'));
  assert.ok(backupPanel.includes('<IconFileExport'));
  assert.ok(backupPanel.includes('<IconFolderCheck'));
});

test('Global AppNotificationProvider wraps App.tsx and removes legacy inline action banners', () => {
  const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.ok(appSource.includes('<AppNotificationProvider>'));
  assert.ok(!appSource.includes('backupToast'), 'App.tsx should not use legacy backupToast');
  assert.ok(!appSource.includes('printMessage'), 'App.tsx should not use legacy printMessage');
  assert.ok(!appSource.includes('printError'), 'App.tsx should not use legacy printError');

  const historySource = fs.readFileSync(path.resolve('src/components/HistoryPanel.tsx'), 'utf8');
  assert.ok(historySource.includes('useAppNotify'));
  assert.ok(!historySource.includes('actionToast'), 'HistoryPanel should not use legacy actionToast');

  const chartSource = fs.readFileSync(path.resolve('src/components/RevenueChart.tsx'), 'utf8');
  assert.ok(chartSource.includes('useAppNotify'));
  assert.ok(!chartSource.includes('exportFeedback'), 'RevenueChart should not use legacy exportFeedback');

  const paymentSource = fs.readFileSync(path.resolve('src/components/PaymentQrPanel.tsx'), 'utf8');
  assert.ok(paymentSource.includes('useAppNotify'));
  assert.ok(!paymentSource.includes('setNotice('), 'PaymentQrPanel should not use legacy notice banner');

  const previewSource = fs.readFileSync(
    path.resolve('src/components/BackupImagePreviewModal.tsx'),
    'utf8'
  );
  assert.ok(previewSource.includes('useAppNotify'));
  assert.ok(
    !previewSource.includes('downloadStatus'),
    'BackupImagePreviewModal should not use legacy downloadStatus banner'
  );

  const qrInputSource = fs.readFileSync(path.resolve('src/components/QrInputPanel.tsx'), 'utf8');
  assert.ok(qrInputSource.includes('useAppNotify'));
  assert.ok(
    !qrInputSource.includes('statusNotice') && !qrInputSource.includes('statusError'),
    'QrInputPanel should not use legacy inline statusNotice/statusError banners'
  );

  const backupSource = fs.readFileSync(
    path.resolve('src/components/BackupRestorePanel.tsx'),
    'utf8'
  );
  assert.ok(
    !backupSource.includes('folderNotice') && !backupSource.includes('folderError'),
    'BackupRestorePanel should not use legacy inline folderNotice/folderError banners'
  );
});

test('AppNotificationProvider adheres to Safe Area variables (zero env() overlap)', () => {
  const providerSource = fs.readFileSync(
    path.resolve('src/components/ui/AppNotificationProvider.tsx'),
    'utf8'
  );
  assert.ok(providerSource.includes('var(--safe-top)'));
  assert.ok(providerSource.includes('var(--safe-left)'));
  assert.ok(providerSource.includes('var(--safe-right)'));
  assert.doesNotMatch(providerSource, /env\(safe-area-inset-/);
});

console.log(`\nALL ${passed} GLOBAL NOTIFICATION SYSTEM TESTS PASSED.`);
