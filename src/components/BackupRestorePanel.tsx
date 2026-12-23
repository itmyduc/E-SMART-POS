import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BackupImagePreviewModal } from './BackupImagePreviewModal';
import { AppConfirmPopup, AppPopup } from './ui/AppPopup';
import {
  IconCheck,
  IconCheckSquare,
  IconChevronDown,
  IconClose,
  IconCopy,
  IconDelete,
  IconDownload,
  IconError,
  IconEye,
  IconEyeOff,
  IconFileImage,
  IconFileJson,
  IconFolder,
  IconInfo,
  IconLoading,
  IconLock,
  IconRefresh,
  IconRestore,
  IconSearch,
  IconShare,
  IconShield,
  IconSquare,
  IconStorage,
  IconSuccess,
  IconTile,
  IconUpload,
  IconWarning,
  StatusDot,
} from './AppIcons';
import {
  DriverProfile,
  PaperWidth,
  PassengerEntry,
  ReceiptData,
} from '../types/receipt';
import {
  BackupInfoJson,
  BackupIntervalDays,
  BackupNeedsPasswordError,
  BackupRecord,
  BackupRetentionCount,
  BackupSettings,
  StoredImageRecord,
  SystemStoragePermissionState,
  buildBackupInfoJson,
  deleteBackupImages,
  deleteBackupRecord,
  deleteBackupRecords,
  downloadBackupJsonToDevice,
  formatBytes,
  getSavedDirectoryHandle,
  getSessionBackupPassword,
  isDirectoryPickerSupported,
  listBackupRecords,
  listStoredImages,
  migrateLegacyBackupFolderToNew,
  parseAndValidateBackupJson,
  pickAndSaveBackupDirectory,
  querySystemStoragePermission,
  readBackupFilesFromSystemFolder,
  requestSystemFolderReadWritePermission,
  setSessionBackupPassword,
} from '../utils/backupManager';
import {
  APP_STORAGE_FOLDER,
  LEGACY_STORAGE_FOLDER,
  formatBackupFolderLabel,
} from '../utils/storagePaths';
import { getAndroidBridge } from '../utils/thermalPrinter';
import { PaymentQrProfile, parseVndAmount } from '../utils/vietqr';

interface BackupRestorePanelProps {
  history: ReceiptData[];
  profile: DriverProfile;
  paymentProfile: PaymentQrProfile;
  paperWidth: PaperWidth;
  backupSettings: BackupSettings;
  isBackingUp: boolean;
  backupVersionTick: number;
  onUpdateBackupSettings: (next: BackupSettings) => void;
  onRunManualBackup: () => Promise<BackupRecord | null>;
  onRestoreBackup: (payload: {
    history: ReceiptData[];
    passengerDirectory?: PassengerEntry[];
    profile?: DriverProfile;
    paymentProfile?: PaymentQrProfile;
    paperWidth?: PaperWidth;
  }) => void;
}

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

function formatTriggerLabel(trigger: BackupRecord['trigger']): string {
  switch (trigger) {
    case 'manual':
      return 'Thủ công';
    case 'scheduled':
      return 'Định kỳ';
    case 'data_change':
      return 'Tự động khi sửa/thêm';
    case 'overdue_resume':
      return 'Bù quá hạn';
  }
}

export const BackupRestorePanel: React.FC<BackupRestorePanelProps> = ({
  history,
  backupSettings,
  isBackingUp,
  backupVersionTick,
  onUpdateBackupSettings,
  onRunManualBackup,
  onRestoreBackup,
}) => {
  const [records, setRecords] = useState<BackupRecord[]>([]);
  const [images, setImages] = useState<StoredImageRecord[]>([]);
  const [hasLinkedFolder, setHasLinkedFolder] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [passwordInput, setPasswordInput] = useState(
    () => getSessionBackupPassword() || ''
  );
  const [showPassword, setShowPassword] = useState(false);

  // Restore password prompt state
  const [pendingEncryptedRaw, setPendingEncryptedRaw] = useState<{
    fileName: string;
    rawText: string;
  } | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [showRestorePassword, setShowRestorePassword] = useState(false);
  const [restorePasswordError, setRestorePasswordError] = useState<string | null>(
    null
  );

  // Folder explorer modal state
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [folderTab, setFolderTab] = useState<'database' | 'images' | 'info'>(
    'database'
  );
  const [infoJsonPreview, setInfoJsonPreview] =
    useState<BackupInfoJson | null>(null);
  const [copiedInfoJson, setCopiedInfoJson] = useState(false);
  const [previewImageRecord, setPreviewImageRecord] =
    useState<StoredImageRecord | null>(null);
  const [selectedImagePaths, setSelectedImagePaths] = useState<string[]>([]);
  const [pendingImageDelete, setPendingImageDelete] = useState<
    StoredImageRecord[] | null
  >(null);
  const [isDeletingImages, setIsDeletingImages] = useState(false);
  const [folderNotice, setFolderNotice] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);

  // Database history filters, search, expansion & pagination
  const [historyFilter, setHistoryFilter] = useState<
    'all' | 'manual' | 'auto' | 'encrypted'
  >('all');
  const [historyQuery, setHistoryQuery] = useState('');
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
  const [copiedChecksumId, setCopiedChecksumId] = useState<string | null>(null);
  const [showAllRecords, setShowAllRecords] = useState(false);

  // System folder read/write permissions & JSON preview modal fallback
  const [permState, setPermState] =
    useState<SystemStoragePermissionState | null>(null);
  const [isSyncingFolder, setIsSyncingFolder] = useState(false);
  const [legacyDetected, setLegacyDetected] = useState<{
    backupCount: number;
    imageCount: number;
  } | null>(null);
  const [isMigratingLegacy, setIsMigratingLegacy] = useState(false);
  const [jsonModalRecord, setJsonModalRecord] = useState<{
    fileName: string;
    jsonText: string;
  } | null>(null);
  const [copiedJsonModal, setCopiedJsonModal] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    description: React.ReactNode;
    details?: React.ReactNode;
    note?: string;
    confirmLabel: string;
    cancelLabel?: string;
    tone?: 'brand' | 'danger' | 'amber';
    icon?: React.ReactNode;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [isConfirmRunning, setIsConfirmRunning] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dirPickerSupported = isDirectoryPickerSupported();

  const refreshVault = async () => {
    const [bkp, imgs, dirHandle, pState] = await Promise.all([
      listBackupRecords(),
      listStoredImages(),
      getSavedDirectoryHandle(),
      querySystemStoragePermission(),
    ]);
    setRecords(bkp);
    setImages(imgs);
    setHasLinkedFolder(Boolean(dirHandle));
    setPermState(pState);
    const info = await buildBackupInfoJson(bkp, backupSettings.folderLabel);
    setInfoJsonPreview(info);
  };

  useEffect(() => {
    refreshVault();
  }, [backupVersionTick, backupSettings.folderLabel]);

  const databaseTotalBytes = useMemo(
    () => records.reduce((s, r) => s + r.byteSize, 0),
    [records]
  );

  const totalUsedBytes = useMemo(() => {
    const imgBytes = images.reduce((s, i) => s + i.byteSize, 0);
    return databaseTotalBytes + imgBytes;
  }, [databaseTotalBytes, images]);

  const selectedImagePathSet = useMemo(() => {
    const existing = new Set(images.map((img) => img.path));
    return new Set(selectedImagePaths.filter((p) => existing.has(p)));
  }, [images, selectedImagePaths]);

  const selectedImages = useMemo(
    () => images.filter((img) => selectedImagePathSet.has(img.path)),
    [images, selectedImagePathSet]
  );

  const selectedImagesBytes = useMemo(
    () => selectedImages.reduce((s, img) => s + img.byteSize, 0),
    [selectedImages]
  );

  const allImagesSelected =
    images.length > 0 && selectedImages.length === images.length;

  const pendingDeleteBytes = useMemo(
    () =>
      (pendingImageDelete || []).reduce(
        (s, img) => s + (Number.isFinite(img.byteSize) ? img.byteSize : 0),
        0
      ),
    [pendingImageDelete]
  );

  const filterCounts = useMemo(() => {
    let manual = 0;
    let auto = 0;
    let encrypted = 0;
    for (const r of records) {
      if (r.trigger === 'manual') manual += 1;
      else auto += 1;
      if (r.encrypted) encrypted += 1;
    }
    return { all: records.length, manual, auto, encrypted };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (historyFilter === 'manual' && rec.trigger !== 'manual') return false;
      if (historyFilter === 'auto' && rec.trigger === 'manual') return false;
      if (historyFilter === 'encrypted' && !rec.encrypted) return false;
      if (!q) return true;
      const dateStr = new Date(rec.createdAt)
        .toLocaleString('vi-VN')
        .toLowerCase();
      return (
        rec.fileName.toLowerCase().includes(q) ||
        dateStr.includes(q) ||
        formatTriggerLabel(rec.trigger).toLowerCase().includes(q) ||
        rec.checksumSha256.toLowerCase().includes(q)
      );
    });
  }, [records, historyFilter, historyQuery]);

  const visibleRecords = useMemo(() => {
    if (showAllRecords || historyQuery.trim()) return filteredRecords;
    return filteredRecords.slice(0, 5);
  }, [filteredRecords, showAllRecords, historyQuery]);

  const totalRevenue = useMemo(
    () =>
      history.reduce(
        (sum, item) => sum + parseVndAmount(item.total_pay_display),
        0
      ),
    [history]
  );

  const handleToggleAuto = () => {
    const nextEnabled = !backupSettings.enabled;
    onUpdateBackupSettings({ ...backupSettings, enabled: nextEnabled });
    setError(null);
    setNotice(
      nextEnabled
        ? `Đã bật sao lưu tự động (chu kỳ ${backupSettings.intervalDays} ngày).`
        : 'Đã tắt sao lưu tự động định kỳ.'
    );
  };

  const handleSelectInterval = (days: BackupIntervalDays) => {
    onUpdateBackupSettings({ ...backupSettings, intervalDays: days });
    setError(null);
    setNotice(`Đã cập nhật chu kỳ sao lưu: mỗi ${days} ngày.`);
  };

  const handleSelectRetention = (count: BackupRetentionCount) => {
    onUpdateBackupSettings({ ...backupSettings, retentionCount: count });
    setError(null);
    setNotice(`Hệ thống sẽ giữ lại tối đa ${count} bản sao lưu gần nhất.`);
  };

  const handleTogglePasswordProtection = () => {
    const nextProtected = !backupSettings.passwordProtected;
    if (!nextProtected) {
      setSessionBackupPassword(null);
      setPasswordInput('');
    }
    onUpdateBackupSettings({
      ...backupSettings,
      passwordProtected: nextProtected,
    });
    setError(null);
    setNotice(
      nextProtected
        ? 'Đã bật chế độ mã hóa AES-256-GCM. Hãy nhập mật khẩu bảo vệ bên dưới.'
        : 'Đã tắt bảo vệ bằng mật khẩu.'
    );
  };

  const handleSaveSessionPassword = () => {
    const trimmed = passwordInput.trim();
    if (trimmed.length < 4) {
      setError('Mật khẩu bảo vệ sao lưu cần ít nhất 4 ký tự.');
      return;
    }
    setSessionBackupPassword(trimmed);
    setError(null);
    setNotice('Đã kích hoạt mật khẩu mã hóa AES-256 cho phiên sao lưu này.');
  };

  const handleChooseFolder = async () => {
    setError(null);
    setNotice(null);
    if (!dirPickerSupported) {
      setError(
        'Trong WebView APK / trình duyệt này, Android không hỗ trợ chọn thư mục SAF web. Hãy bấm "Cấp quyền đọc/ghi" để mở quyền bộ nhớ Android và dùng nút Tải về file JSON.'
      );
      return;
    }
    try {
      const handle = await pickAndSaveBackupDirectory();
      const nextLabel = formatBackupFolderLabel(handle.name);
      onUpdateBackupSettings({
        ...backupSettings,
        folderLabel: nextLabel,
      });
      await refreshVault();
      setNotice(
        `Đã liên kết thư mục "${nextLabel}" với quyền đọc & ghi file trực tiếp.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể chọn thư mục lưu.'
      );
    }
  };

  const handleRequestReadWritePermission = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await requestSystemFolderReadWritePermission();
      if (res.folderName) {
        onUpdateBackupSettings({
          ...backupSettings,
          folderLabel: formatBackupFolderLabel(res.folderName),
        });
      }
      window.setTimeout(() => {
        void refreshVault();
      }, 600);
      await refreshVault();
      if (res.granted) {
        setNotice(res.message);
        if (showFolderModal) setFolderNotice(res.message);
      } else {
        setError(res.message);
        if (showFolderModal) setFolderError(res.message);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể yêu cầu quyền đọc/ghi thư mục hệ thống.';
      setError(msg);
      if (showFolderModal) setFolderError(msg);
    }
  };

  const handleToggleSelectImage = (path: string) => {
    setSelectedImagePaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleToggleSelectAllImages = () => {
    if (allImagesSelected) {
      setSelectedImagePaths([]);
    } else {
      setSelectedImagePaths(images.map((img) => img.path));
    }
  };

  const handleConfirmDeleteImages = async () => {
    if (!pendingImageDelete || pendingImageDelete.length === 0 || isDeletingImages) {
      return;
    }
    setIsDeletingImages(true);
    setFolderNotice(null);
    setFolderError(null);
    try {
      const res = await deleteBackupImages(pendingImageDelete);
      if (
        previewImageRecord &&
        res.deletedPaths.includes(previewImageRecord.path)
      ) {
        setPreviewImageRecord(null);
      }
      if (res.deletedPaths.length > 0) {
        const deletedSet = new Set(res.deletedPaths);
        setSelectedImagePaths((prev) => prev.filter((p) => !deletedSet.has(p)));
      }
      await refreshVault();

      if (res.deletedCount > 0) {
        const msg = `Đã xoá ${res.deletedCount} ảnh hóa đơn khỏi thư mục sao lưu (giải phóng ${formatBytes(res.freedBytes)}).`;
        setFolderNotice(msg);
        setNotice(msg);
      }
      if (res.permissionWarning) {
        setFolderError(res.permissionWarning);
      } else if (res.errors.length > 0) {
        const errMsg = res.errors[0];
        setFolderError(errMsg);
        setError(errMsg);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể xoá ảnh hóa đơn đã chọn. Vui lòng thử lại.';
      setFolderError(msg);
      setError(msg);
    } finally {
      setIsDeletingImages(false);
      setPendingImageDelete(null);
    }
  };

  const handleReadFromSystemFolder = async () => {
    setError(null);
    setNotice(null);
    setLegacyDetected(null);
    setIsSyncingFolder(true);
    try {
      const res = await readBackupFilesFromSystemFolder();
      await refreshVault();
      if (res.legacyFoundCount > 0 || res.legacyImageCount > 0) {
        setLegacyDetected({
          backupCount: res.legacyFoundCount,
          imageCount: res.legacyImageCount,
        });
      }
      const legacySuffix =
        res.legacyFoundCount > 0 || res.legacyImageCount > 0
          ? ` (phát hiện ${res.legacyFoundCount} file JSON, ${res.legacyImageCount} ảnh trong thư mục cũ "${LEGACY_STORAGE_FOLDER}" — đã đọc an toàn, không xóa dữ liệu cũ)`
          : '';
      setNotice(
        (res.importedCount > 0
          ? `Đã đọc thư mục hệ thống: tìm thấy ${res.totalFoundOnDisk} file JSON (${res.imageCountOnDisk} ảnh) và nạp thêm ${res.importedCount} bản sao lưu mới.`
          : `Đã kiểm tra thư mục hệ thống (${res.totalFoundOnDisk} file JSON, ${res.imageCountOnDisk} ảnh): dữ liệu trong ứng dụng đã đồng bộ đầy đủ.`) +
          legacySuffix
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đọc tệp từ thư mục hệ thống.'
      );
    } finally {
      setIsSyncingFolder(false);
    }
  };

  const handleMigrateLegacyFolder = () => {
    if (!legacyDetected) return;
    setConfirmDialog({
      title: 'Sao chép từ thư mục cũ?',
      description: (
        <>
          Sao chép dữ liệu từ{' '}
          <span className="font-semibold text-slate-900 dark:text-white">
            {LEGACY_STORAGE_FOLDER}
          </span>{' '}
          sang{' '}
          <span className="font-semibold text-[#007070] dark:text-teal-300">
            {APP_STORAGE_FOLDER}
          </span>
          .
        </>
      ),
      details: (
        <div className="text-xs text-slate-700 dark:text-slate-200 tabular-nums space-y-0.5">
          <div className="font-semibold">
            {legacyDetected.backupCount} file JSON · {legacyDetected.imageCount} ảnh hóa đơn
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Các tệp đã tồn tại sẽ được bỏ qua để tránh trùng lặp.
          </div>
        </div>
      ),
      note: `Dữ liệu gốc trong "${LEGACY_STORAGE_FOLDER}" sẽ KHÔNG bị xóa hoặc ghi đè.`,
      confirmLabel: 'Sao chép ngay',
      cancelLabel: 'Hủy',
      tone: 'brand',
      icon: <IconFolder className="w-5 h-5" />,
      onConfirm: async () => {
        setError(null);
        setNotice(null);
        setIsMigratingLegacy(true);
        try {
          const res = await migrateLegacyBackupFolderToNew();
          await refreshVault();
          setLegacyDetected(null);
          setNotice(
            `Đã sao chép an toàn sang "${APP_STORAGE_FOLDER}": ${res.copiedBackups} bản sao lưu, ${res.copiedImages} ảnh (bỏ qua ${res.skippedBackups} JSON, ${res.skippedImages} ảnh đã có). Dữ liệu gốc trong "${LEGACY_STORAGE_FOLDER}" được giữ nguyên.`
          );
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : `Không thể sao chép dữ liệu từ "${LEGACY_STORAGE_FOLDER}" sang "${APP_STORAGE_FOLDER}".`
          );
        } finally {
          setIsMigratingLegacy(false);
        }
      },
    });
  };

  const handleManualBackupClick = async () => {
    setError(null);
    setNotice(null);
    if (backupSettings.passwordProtected && !getSessionBackupPassword()) {
      setError(
        'Bạn đang bật bảo vệ bằng mật khẩu. Vui lòng nhập và xác nhận mật khẩu trước khi sao lưu.'
      );
      return;
    }

    try {
      const created = await onRunManualBackup();
      await refreshVault();
      if (created) {
        setNotice(
          created.writtenToDeviceFolder
            ? `Đã sao lưu "${created.fileName}" (${created.receiptCount} biên lai, ${created.imageCount} ảnh) vào thư mục thiết bị và kho nội bộ.`
            : `Đã sao lưu thành công "${created.fileName}" (${created.receiptCount} biên lai, ${created.imageCount} ảnh · ${formatBytes(created.byteSize)}).`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Sao lưu thất bại. Vui lòng thử lại.'
      );
    }
  };

  const downloadJsonText = async (jsonText: string, fileName: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await downloadBackupJsonToDevice(jsonText, fileName);
      if (!res.cancelled) {
        setNotice(res.message);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Không thể tải tệp "${fileName}" về máy.`
      );
    }
  };

  const shareJsonRecord = async (record: BackupRecord) => {
    setError(null);
    setNotice(null);

    const bridge = getAndroidBridge();
    if (bridge) {
      try {
        const bytes = new TextEncoder().encode(record.jsonText);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        const base64 = btoa(binary);

        if (bridge.shareFileWithStatus) {
          const status = bridge.shareFileWithStatus(
            base64,
            record.fileName,
            'application/json',
            'file',
            'Sao lưu E-SMART POS',
            `Bản sao lưu ${record.receiptCount} biên lai (${record.fileName})`
          );
          if (status === 'OK') {
            setNotice(
              `Đã mở trình chia sẻ Android cho "${record.fileName}" — chọn Google Drive, Zalo hoặc Tệp để lưu.`
            );
            return;
          }
          if (status.startsWith('ERR:')) {
            setError(
              `Không thể chia sẻ tệp sao lưu trên Android: ${status.slice(4)}`
            );
            return;
          }
        }

        if (bridge.sharePngBase64) {
          const ok = bridge.sharePngBase64(
            base64,
            record.fileName,
            'file',
            'Sao lưu E-SMART POS',
            `Bản sao lưu ${record.receiptCount} biên lai (${record.fileName})`
          );
          if (ok) {
            setNotice(
              `Đã mở trình chia sẻ Android cho "${record.fileName}" — chọn Google Drive, Zalo hoặc Tệp để lưu.`
            );
            return;
          }
          setError(
            `Không thể mở trình chia sẻ Android cho "${record.fileName}".`
          );
          return;
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? `Không thể chia sẻ bản sao lưu: ${err.message}`
            : `Không thể chia sẻ bản sao lưu "${record.fileName}".`
        );
        return;
      }
    }

    const blob = new Blob([record.jsonText], {
      type: 'application/json;charset=utf-8',
    });
    const file = new File([blob], record.fileName, {
      type: 'application/json',
    });

    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
      share?: (data?: ShareData) => Promise<void>;
    };

    if (typeof nav.share === 'function') {
      const canShareFiles =
        typeof nav.canShare === 'function'
          ? nav.canShare({ files: [file] })
          : true;
      if (canShareFiles) {
        try {
          await nav.share({
            title: 'Sao lưu E-SMART POS',
            text: `Bản sao lưu ${record.receiptCount} biên lai (${record.fileName})`,
            files: [file],
          });
          setNotice(
            `Đã mở trình chia sẻ tệp "${record.fileName}" — chọn Google Drive hoặc Zalo để lưu.`
          );
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
    }

    await downloadJsonText(record.jsonText, record.fileName);
  };

  const handleShareLatest = async () => {
    if (records.length > 0) {
      await shareJsonRecord(records[0]);
      return;
    }
    const created = await onRunManualBackup();
    await refreshVault();
    if (created) {
      await shareJsonRecord(created);
    }
  };

  const performValidatedRestore = async (
    rawText: string,
    sourceLabel: string,
    password?: string
  ) => {
    const result = await parseAndValidateBackupJson(rawText, password);
    setPendingEncryptedRaw(null);
    setRestorePassword('');
    setRestorePasswordError(null);

    setConfirmDialog({
      title: 'Xác nhận khôi phục dữ liệu?',
      description: (
        <>
          Khôi phục{' '}
          <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
            {result.history.length} biên lai
          </span>{' '}
          từ bản sao lưu này.
        </>
      ),
      details: (
        <div className="space-y-1 text-xs">
          <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
            {sourceLabel}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Chuẩn dữ liệu v{result.schemaVersion} · {result.history.length} hóa đơn
          </div>
        </div>
      ),
      note: 'Dữ liệu hiện có trên máy sẽ được giữ nguyên và gộp tự động chống trùng lặp.',
      confirmLabel: 'Khôi phục ngay',
      cancelLabel: 'Hủy',
      tone: 'brand',
      icon: <IconRestore className="w-5 h-5" />,
      onConfirm: () => {
        onRestoreBackup({
          history: result.history,
          passengerDirectory: result.passengerDirectory,
          profile: result.driverProfile,
          paymentProfile: result.paymentProfile,
          paperWidth: result.paperWidth,
        });
        setNotice(
          `Đã kiểm tra toàn vẹn và khôi phục thành công ${result.history.length} biên lai từ "${sourceLabel}".`
        );
      },
    });
    return true;
  };

  const handleRestoreFromRecord = async (record: BackupRecord) => {
    setError(null);
    setNotice(null);
    try {
      const currentPw = getSessionBackupPassword() || undefined;
      await performValidatedRestore(record.jsonText, record.fileName, currentPw);
    } catch (err) {
      if (err instanceof BackupNeedsPasswordError) {
        setPendingEncryptedRaw({
          fileName: record.fileName,
          rawText: record.jsonText,
        });
        setRestorePassword('');
        setRestorePasswordError(null);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể khôi phục từ bản sao lưu này.'
      );
    }
  };

  const handleImportJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setNotice(null);

    let rawText = '';
    try {
      rawText = await file.text();
      await performValidatedRestore(
        rawText,
        file.name,
        getSessionBackupPassword() || undefined
      );
    } catch (err) {
      if (err instanceof BackupNeedsPasswordError) {
        setPendingEncryptedRaw({ fileName: file.name, rawText });
        setRestorePassword('');
        setRestorePasswordError(null);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Tệp JSON không hợp lệ hoặc bị hỏng.'
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmitRestorePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncryptedRaw) return;
    setRestorePasswordError(null);
    try {
      await performValidatedRestore(
        pendingEncryptedRaw.rawText,
        pendingEncryptedRaw.fileName,
        restorePassword
      );
    } catch (err) {
      setRestorePasswordError(
        err instanceof Error ? err.message : 'Mật khẩu không chính xác.'
      );
    }
  };

  const handleDeleteRecord = (record: BackupRecord) => {
    setConfirmDialog({
      title: 'Xóa bản sao lưu?',
      description: 'Bản sao lưu này sẽ bị xóa khỏi danh sách lưu trữ.',
      details: (
        <div className="space-y-0.5 text-xs">
          <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
            {record.fileName}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {record.receiptCount} biên lai · {formatBytes(record.byteSize)}
          </div>
        </div>
      ),
      note: 'Dữ liệu biên lai đang sử dụng trên máy vẫn được giữ nguyên.',
      confirmLabel: 'Xóa bản lưu',
      cancelLabel: 'Giữ lại',
      tone: 'danger',
      icon: <IconDelete className="w-5 h-5" />,
      onConfirm: async () => {
        await deleteBackupRecord(record);
        await refreshVault();
        setNotice(`Đã xóa bản sao lưu "${record.fileName}".`);
      },
    });
  };

  const handlePruneOldRecords = () => {
    if (records.length <= 1) return;
    const older = records.slice(1);
    const newest = records[0];
    setConfirmDialog({
      title: 'Dọn dẹp bản sao lưu cũ?',
      description: (
        <>
          Xóa{' '}
          <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
            {older.length} bản sao lưu cũ hơn
          </span>{' '}
          và chỉ giữ lại bản mới nhất.
        </>
      ),
      details: (
        <div className="space-y-0.5 text-xs">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Bản được giữ lại:
          </div>
          <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
            {newest.fileName}
          </div>
        </div>
      ),
      note: 'Dữ liệu biên lai hiện có trong ứng dụng hoàn toàn không bị ảnh hưởng.',
      confirmLabel: 'Xóa bản cũ',
      cancelLabel: 'Hủy',
      tone: 'danger',
      icon: <IconDelete className="w-5 h-5" />,
      onConfirm: async () => {
        await deleteBackupRecords(older);
        await refreshVault();
        setShowAllRecords(false);
        setNotice(
          `Đã dọn sạch ${older.length} bản sao lưu cũ và giữ lại bản mới nhất.`
        );
      },
    });
  };

  const handleCopyChecksum = async (record: BackupRecord) => {
    try {
      await navigator.clipboard.writeText(record.checksumSha256);
      setCopiedChecksumId(record.id);
      window.setTimeout(() => setCopiedChecksumId(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const statusText = isBackingUp
    ? 'Đang lưu...'
    : backupSettings.lastStatus === 'error'
      ? 'Lỗi sao lưu'
      : backupSettings.enabled
        ? `Bật · ${backupSettings.intervalDays} ngày`
        : 'Tắt';

  const lastBackupFormatted = backupSettings.lastBackupAt
    ? new Date(backupSettings.lastBackupAt).toLocaleString('vi-VN')
    : 'Chưa sao lưu';

  return (
    <div className="space-y-4">
      {/* 1. Trạng thái & Thống kê sao lưu */}
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 sm:px-5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <IconStorage className="w-4 h-4 text-[#008080]" />
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              Trạng thái sao lưu
            </h2>
          </div>
          <span
            title={
              backupSettings.lastStatus === 'error'
                ? backupSettings.lastError || 'Lỗi sao lưu'
                : statusText
            }
            className="text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isBackingUp ? (
              <IconLoading className="w-3.5 h-3.5 text-[#008080] animate-spin" />
            ) : backupSettings.lastStatus === 'error' ? (
              <IconError className="w-3.5 h-3.5 text-red-600" />
            ) : (
              <StatusDot state={backupSettings.enabled ? 'online' : 'offline'} />
            )}
            <span
              className={
                backupSettings.lastStatus === 'error'
                  ? 'text-red-700'
                  : backupSettings.enabled
                    ? 'text-[#007070]'
                    : 'text-slate-500'
              }
            >
              {statusText}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
          <div className="p-3.5 sm:p-4 border-r sm:border-r-0 border-slate-100">
            <div className="text-[11px] text-slate-500">Bản sao lưu</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
              {records.length} bản
            </div>
          </div>
          <div className="p-3.5 sm:p-4">
            <div className="text-[11px] text-slate-500">Dung lượng dùng</div>
            <div className="text-lg font-bold text-[#007070] tabular-nums mt-0.5">
              {formatBytes(totalUsedBytes)}
            </div>
          </div>
          <div className="p-3.5 sm:p-4 border-r sm:border-r-0 border-slate-100">
            <div className="text-[11px] text-slate-500">Biên lai · Ảnh</div>
            <div className="text-sm font-semibold text-slate-900 tabular-nums mt-1">
              {history.length} HĐ · {images.length} ảnh
            </div>
          </div>
          <div className="p-3.5 sm:p-4">
            <div className="text-[11px] text-slate-500">Gần nhất</div>
            <div className="text-xs font-semibold text-slate-800 tabular-nums mt-1 truncate">
              {lastBackupFormatted}
            </div>
          </div>
        </div>

        <div className="px-4 py-2.5 sm:px-5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="min-w-0 truncate">
            Thư mục: <span className="font-mono text-slate-800">{backupSettings.folderLabel}</span>
            {hasLinkedFolder && (
              <span className="text-[#007070] font-medium"> · Đã liên kết ghi trực tiếp</span>
            )}
          </div>
          <div className="tabular-nums text-slate-500">
            Tổng thu lịch sử: {formatVnd(totalRevenue)}
          </div>
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs sm:text-sm text-teal-900 leading-relaxed flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <IconSuccess className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">{notice}</span>
          </div>
          {legacyDetected && (
            <button
              type="button"
              onClick={handleMigrateLegacyFolder}
              disabled={isMigratingLegacy}
              className="min-h-[34px] px-3 rounded-lg bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {isMigratingLegacy
                ? 'Đang sao chép...'
                : `Chuyển sang ${APP_STORAGE_FOLDER}`}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs sm:text-sm text-red-800 leading-relaxed flex items-start gap-2">
          <IconError className="w-4 h-4 text-red-600 mt-0.5" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      {/* 2. Cài đặt sao lưu */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
              Cài đặt sao lưu
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Tự động định kỳ hoặc khi có dữ liệu mới
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={backupSettings.enabled}
            onClick={handleToggleAuto}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              backupSettings.enabled
                ? 'bg-[#008080] text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {backupSettings.enabled ? 'Bật' : 'Tắt'}
          </button>
        </div>

        {/* Chu kỳ sao lưu */}
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5">
            Chu kỳ sao lưu tự động
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {([1, 3, 7, 30] as BackupIntervalDays[]).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => handleSelectInterval(days)}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap px-1 ${
                  backupSettings.intervalDays === days
                    ? 'border-[#008080] bg-teal-50 text-[#007070]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {days === 1 ? 'Mỗi ngày' : `${days} ngày`}
              </button>
            ))}
          </div>
        </div>

        {/* Giữ lại bản sao lưu */}
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5">
            Số bản sao lưu giữ lại gần nhất
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {([7, 15, 30] as BackupRetentionCount[]).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => handleSelectRetention(cnt)}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                  backupSettings.retentionCount === cnt
                    ? 'border-[#008080] bg-teal-50 text-[#007070]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Giữ {cnt} bản
              </button>
            ))}
          </div>
        </div>

        {/* Quyền đọc/ghi thư mục hệ thống & Thư mục lưu trữ */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800">
                Quyền đọc thư mục &amp; ghi file hệ thống
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {permState?.androidBridgeAvailable
                  ? permState.androidStorageGranted
                    ? 'Android APK: Đã cấp quyền bộ nhớ · Hỗ trợ lưu/chia sẻ trực tiếp file JSON'
                    : 'Android APK: Chưa cấp quyền bộ nhớ — hãy bấm Cấp quyền đọc/ghi'
                  : permState?.folderLinked && permState.folderPermission === 'granted'
                    ? `Đã cấp quyền Đọc & Ghi vào "${formatBackupFolderLabel(permState.folderName)}"`
                    : permState?.folderLinked
                      ? `Đã liên kết "${permState.folderName}" (cần xác nhận lại quyền đọc/ghi)`
                      : dirPickerSupported
                        ? 'Chưa liên kết thư mục — bấm Chọn thư mục hoặc Cấp quyền đọc/ghi'
                        : 'Trình duyệt hỗ trợ lưu qua hộp thoại Hệ thống / Tải xuống (Downloads)'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleRequestReadWritePermission}
              className="min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Cấp quyền
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleChooseFolder}
              title="Chọn thư mục lưu"
              className="min-h-[44px] min-w-0 px-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
            >
              <IconFolder className="w-4 h-4 text-[#008080]" />
              <span className="truncate">Thư mục</span>
            </button>

            <button
              type="button"
              onClick={handleReadFromSystemFolder}
              disabled={isSyncingFolder}
              title="Đọc từ thư mục"
              className="min-h-[44px] min-w-0 px-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
            >
              <IconRefresh
                className={`w-4 h-4 text-[#008080] ${
                  isSyncingFolder ? 'animate-spin' : ''
                }`}
              />
              <span className="truncate">
                {isSyncingFolder ? 'Đang đọc' : 'Đồng bộ'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFolderNotice(null);
                setFolderError(null);
                setShowFolderModal(true);
                void refreshVault();
              }}
              title="Mở thư mục sao lưu"
              className="min-h-[44px] min-w-0 px-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
            >
              <IconStorage className="w-4 h-4 text-slate-600" />
              <span className="truncate">Quản lý</span>
            </button>
          </div>
        </div>

        {/* Bảo vệ bằng mật khẩu */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <IconLock className="w-4 h-4 text-[#008080]" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800">
                  Mã hóa sao lưu bằng mật khẩu (AES-256)
                </div>
                <div className="text-[11px] text-slate-500">
                  Chỉ giải mã khi nhập đúng mật khẩu đã đặt
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleTogglePasswordProtection}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                backupSettings.passwordProtected
                  ? 'bg-[#008080] text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {backupSettings.passwordProtected ? 'Đang bật' : 'Bật'}
            </button>
          </div>

          {backupSettings.passwordProtected && (
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Nhập mật khẩu bảo vệ (>= 4 ký tự)"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white pl-3 pr-10 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Hiện hoặc ẩn mật khẩu"
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <IconEyeOff className="w-4 h-4" />
                  ) : (
                    <IconEye className="w-4 h-4" />
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={handleSaveSessionPassword}
                className="min-h-[42px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1"
              >
                <IconCheck className="w-3.5 h-3.5" />
                <span>Áp dụng</span>
              </button>
            </div>
          )}
        </div>

        {/* Hành động chính: SAO LƯU NGAY / KHÔI PHỤC DỮ LIỆU / Gửi Drive-Zalo */}
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleManualBackupClick}
              disabled={isBackingUp}
              className="min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold transition-all px-4"
            >
              <IconRefresh
                className={`w-4 h-4 ${isBackingUp ? 'animate-spin' : ''}`}
              />
              <span className="truncate">{isBackingUp ? 'Đang sao lưu...' : 'Sao lưu ngay'}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-[#008080] bg-teal-50/60 hover:bg-teal-50 text-[#007070] text-sm font-semibold transition-colors px-4"
            >
              <IconUpload className="w-4 h-4" />
              <span className="truncate">Khôi phục</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleShareLatest}
            disabled={isBackingUp}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-colors px-4"
          >
            <IconShare className="w-4 h-4 text-[#008080]" />
            <span className="truncate">Chia sẻ Drive / Zalo</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            className="hidden"
          />
        </div>
      </section>

      {/* 3. Lịch sử bản sao lưu (Database) */}
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {/* Header + Retention Summary */}
        <div className="p-4 sm:px-5 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <IconFileJson className="w-4 h-4 text-[#008080]" />
                <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                  Lịch sử sao lưu
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                {records.length} / {backupSettings.retentionCount} bản ·{' '}
                {formatBytes(databaseTotalBytes)}
              </p>
            </div>

            {records.length > 1 && (
              <button
                type="button"
                onClick={handlePruneOldRecords}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition-colors"
              >
                Dọn bản cũ
              </button>
            )}
          </div>

          {/* Retention Quota Progress Hairline */}
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#008080] transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (records.length / backupSettings.retentionCount) * 100
                    )
                  )}%`,
                }}
              />
            </div>
          </div>

          {/* Filter Tabs + Search (only when records exist) */}
          {records.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-0.5">
              <div
                role="tablist"
                aria-label="Lọc bản sao lưu"
                className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 shrink-0"
              >
                {(
                  [
                    { id: 'all', label: 'Tất cả', count: filterCounts.all },
                    { id: 'manual', label: 'Tay', count: filterCounts.manual },
                    { id: 'auto', label: 'Tự động', count: filterCounts.auto },
                    { id: 'encrypted', label: 'Mã hóa', count: filterCounts.encrypted },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={historyFilter === tab.id}
                    onClick={() => {
                      setHistoryFilter(tab.id);
                      setShowAllRecords(false);
                    }}
                    className={`min-h-[38px] px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                      historyFilter === tab.id
                        ? 'bg-white text-[#007070] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="hidden sm:inline opacity-70 tabular-nums"> ({tab.count})</span>
                  </button>
                ))}
              </div>

              <div className="relative flex-1 min-w-0">
                <IconSearch className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Tìm ngày, tên tệp hoặc mã SHA-256..."
                  aria-label="Tìm kiếm bản sao lưu"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                />
                {historyQuery && (
                  <button
                    type="button"
                    onClick={() => setHistoryQuery('')}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700"
                  >
                    <IconClose className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Empty / Filtered / Populated States */}
        {records.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <IconTile tone="neutral" size="xl" className="mx-auto w-11 h-11 rounded-2xl">
              <IconFileJson className="w-5 h-5" />
            </IconTile>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800">
                Chưa có bản sao lưu Database nào
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                Nhấn nút sao lưu bên dưới để tạo tệp JSON đầu tiên kèm ảnh JPEG từng hóa đơn và mã kiểm tra SHA-256.
              </p>
            </div>
            <button
              type="button"
              onClick={handleManualBackupClick}
              disabled={isBackingUp}
              className="min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <IconRefresh
                className={`w-3.5 h-3.5 ${isBackingUp ? 'animate-spin' : ''}`}
              />
              <span>Tạo bản sao lưu đầu tiên</span>
            </button>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <p className="text-xs text-slate-600">
              Không tìm thấy bản sao lưu phù hợp với bộ lọc hiện tại.
            </p>
            <button
              type="button"
              onClick={() => {
                setHistoryFilter('all');
                setHistoryQuery('');
              }}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Hiển thị tất cả ({records.length})
            </button>
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100">
              {visibleRecords.map((rec) => {
                const isLatest = records[0]?.id === rec.id;
                const isExpanded = expandedRecordId === rec.id;
                const dateObj = new Date(rec.createdAt);
                const dateDisplay = dateObj.toLocaleDateString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                });
                const timeDisplay = dateObj.toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });

                return (
                  <div
                    key={rec.id}
                    className={`p-4 sm:px-5 transition-colors ${
                      isLatest ? 'bg-teal-50/25' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {/* Left: Primary Human Time + Unboxed Metadata + Mono Filename */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                          <span className="font-bold text-slate-900 tabular-nums">
                            {dateDisplay} · {timeDisplay}
                          </span>
                          {isLatest && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="text-xs font-semibold text-[#007070]">
                                Bản mới nhất
                              </span>
                            </>
                          )}
                          {rec.encrypted && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                                <IconLock className="w-3 h-3" />
                                <span>AES-256</span>
                              </span>
                            </>
                          )}
                          {rec.writtenToDeviceFolder && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="text-xs font-medium text-slate-600">
                                Đã ghi thư mục máy
                              </span>
                            </>
                          )}
                        </div>

                        <div className="text-xs font-mono text-slate-600 truncate">
                          Database/{rec.fileName}
                        </div>

                        <div className="text-xs text-slate-500 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{formatTriggerLabel(rec.trigger)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.receiptCount} biên lai</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.imageCount} ảnh</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700">
                            {formatBytes(rec.byteSize)}
                          </span>
                        </div>
                      </div>

                      {/* Right: 44px Touch Action Bar */}
                      <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                        <button
                          type="button"
                          onClick={() => handleRestoreFromRecord(rec)}
                          className="min-h-[44px] px-3.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-[#007070] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <IconRestore className="w-3.5 h-3.5" />
                          <span>Khôi phục</span>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => shareJsonRecord(rec)}
                            aria-label="Gửi bản sao lưu sang Drive hoặc Zalo"
                            title="Gửi sang Drive / Zalo"
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition-colors"
                          >
                            <IconShare className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              downloadJsonText(rec.jsonText, rec.fileName)
                            }
                            aria-label="Tải về file JSON"
                            title="Tải file JSON"
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition-colors"
                          >
                            <IconDownload className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRecordId((cur) =>
                                cur === rec.id ? null : rec.id
                              )
                            }
                            aria-expanded={isExpanded}
                            aria-label="Xem chi tiết toàn vẹn SHA-256"
                            title="Chi tiết kiểm tra toàn vẹn"
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors"
                          >
                            <IconChevronDown
                              className={`w-4 h-4 transition-transform duration-150 ${
                                isExpanded ? 'rotate-180 text-[#007070]' : ''
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(rec)}
                            aria-label="Xóa bản sao lưu"
                            title="Xóa bản sao lưu"
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 hover:border-red-300 hover:bg-red-50 text-slate-400 hover:text-red-600 flex items-center justify-center transition-colors"
                          >
                            <IconDelete className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Expandable Integrity & Metadata Drawer */}
                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="space-y-0.5">
                          <div className="text-slate-500">
                            Mã kiểm tra toàn vẹn (SHA-256)
                          </div>
                          <div className="flex items-center gap-2">
                            <code className="font-mono text-[11px] text-slate-800 break-all">
                              {rec.checksumSha256}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopyChecksum(rec)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 shrink-0"
                            >
                              {copiedChecksumId === rec.id ? (
                                <>
                                  <IconCheck className="w-3 h-3 text-[#007070]" />
                                  <span className="text-[#007070]">Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <IconCopy className="w-3 h-3" />
                                  <span>Chép</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1 sm:text-right tabular-nums">
                          <div className="text-slate-500">
                            Chuẩn cấu trúc &amp; Nội dung tệp
                          </div>
                          <div className="flex flex-wrap sm:justify-end items-center gap-2">
                            <span className="font-medium text-slate-800">
                              Schema v2 ·{' '}
                              {rec.encrypted
                                ? 'Mã hóa AES-256-GCM'
                                : 'JSON nguyên bản'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setCopiedJsonModal(false);
                                setJsonModalRecord({
                                  fileName: rec.fileName,
                                  jsonText: rec.jsonText,
                                });
                              }}
                              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#007070]"
                            >
                              Xem / Chép JSON
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Show more / Collapse footer */}
            {!historyQuery.trim() && filteredRecords.length > 5 && (
              <div className="p-3 bg-slate-50/70 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAllRecords((v) => !v)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                >
                  {showAllRecords
                    ? 'Thu gọn danh sách (hiển thị 5 bản gần nhất)'
                    : `Xem thêm ${filteredRecords.length - 5} bản sao lưu cũ hơn`}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Modal nhập mật khẩu khi khôi phục tệp mã hóa (Flat iOS Centered Popup) */}
      <AppPopup
        isOpen={Boolean(pendingEncryptedRaw)}
        onClose={() => {
          setPendingEncryptedRaw(null);
          setShowRestorePassword(false);
        }}
        variant="center"
        surface="flat"
        size="sm"
        zIndexClass="z-[82]"
        title="Nhập mật khẩu giải mã"
        subtitle={pendingEncryptedRaw?.fileName}
        icon={<IconShield className="w-4 h-4" />}
        bodyClassName="p-4 sm:p-5"
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setPendingEncryptedRaw(null);
                setShowRestorePassword(false);
              }}
              className="min-h-[44px] rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] text-xs sm:text-sm font-semibold text-[#1C1C1E] dark:text-white hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-[0.98] transition-all"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="decrypt-backup-form"
              className="min-h-[44px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              <IconRestore className="w-4 h-4" />
              <span>Giải mã</span>
            </button>
          </div>
        }
      >
        <form
          id="decrypt-backup-form"
          onSubmit={handleSubmitRestorePassword}
          className="space-y-3.5"
        >
          <p className="text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
            Tệp <strong className="font-mono text-[#1C1C1E] dark:text-white">{pendingEncryptedRaw?.fileName}</strong> đã được mã hóa AES-256. Nhập mật khẩu để xác thực và khôi phục dữ liệu.
          </p>

          {restorePasswordError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FF3B30]/25 bg-[#FF3B30]/10 p-2.5 text-xs text-[#D70015] dark:text-[#FF857D] flex items-start gap-2"
            >
              <IconError className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{restorePasswordError}</span>
            </div>
          )}

          <div className="relative">
            <input
              type={showRestorePassword ? 'text' : 'password'}
              value={restorePassword}
              onChange={(e) => setRestorePassword(e.target.value)}
              placeholder="Nhập mật khẩu giải mã..."
              autoFocus
              className="w-full min-h-[46px] rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] pl-3.5 pr-11 text-sm text-[#1C1C1E] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
            <button
              type="button"
              onClick={() => setShowRestorePassword((v) => !v)}
              aria-label={showRestorePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#6E6E73] dark:text-[#AEAEB2] hover:text-[#1C1C1E] dark:hover:text-white transition-colors"
            >
              {showRestorePassword ? (
                <IconEyeOff className="w-4 h-4" />
              ) : (
                <IconEye className="w-4 h-4" />
              )}
            </button>
          </div>
        </form>
      </AppPopup>

      {/* Modal Sao lưu → Quản lý (Apple iOS Flat Centered Popup) */}
      <AppPopup
        isOpen={showFolderModal}
        onClose={() => {
          setShowFolderModal(false);
          setPreviewImageRecord(null);
          setPendingImageDelete(null);
          setSelectedImagePaths([]);
          setFolderNotice(null);
          setFolderError(null);
          setCopiedInfoJson(false);
        }}
        variant="center"
        surface="flat"
        size="xl"
        zIndexClass="z-50"
        pauseDismiss={Boolean(
          previewImageRecord ||
            jsonModalRecord ||
            pendingEncryptedRaw ||
            confirmDialog ||
            (pendingImageDelete && pendingImageDelete.length > 0)
        )}
        scrollableBody={false}
        title={`Quản lý sao lưu (${backupSettings.folderLabel})`}
        subtitle="Backup/Database, Backup/Images và Backup_Info.json"
        icon={<IconFolder className="w-4 h-4" />}
        footer={
          folderTab === 'info' && infoJsonPreview ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      JSON.stringify(infoJsonPreview, null, 2)
                    );
                    setCopiedInfoJson(true);
                    window.setTimeout(() => setCopiedInfoJson(false), 1800);
                  } catch {
                    // Ignore clipboard permission errors
                  }
                }}
                className="min-h-[44px] rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs sm:text-sm font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
              >
                {copiedInfoJson ? (
                  <>
                    <IconCheck className="w-4 h-4 text-[#007070] dark:text-[#5EEAD4]" />
                    <span className="text-[#007070] dark:text-[#5EEAD4]">
                      Đã sao chép
                    </span>
                  </>
                ) : (
                  <>
                    <IconCopy className="w-4 h-4" />
                    <span>Sao chép</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadJsonText(
                    JSON.stringify(infoJsonPreview, null, 2),
                    'Backup_Info.json'
                  )
                }
                className="min-h-[44px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
              >
                <IconDownload className="w-4 h-4" />
                <span>Tải về JSON</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {/* Apple iOS Flat Segmented Control */}
        <div className="px-3.5 sm:px-4 py-2.5 bg-white dark:bg-[#1C1C1E] border-b border-black/[0.07] dark:border-white/[0.08] shrink-0">
          <div
            role="tablist"
            aria-label="Thư mục sao lưu"
            className="grid grid-cols-3 gap-1 p-1 rounded-[14px] bg-[#F2F2F7] dark:bg-[#2C2C2E]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={folderTab === 'database'}
              onClick={() => setFolderTab('database')}
              title="Thư mục Database"
              className={`min-h-[38px] min-w-0 px-2 rounded-[10px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                folderTab === 'database'
                  ? 'bg-white dark:bg-[#1C1C1E] text-[#007070] dark:text-[#5EEAD4]'
                  : 'text-[#6E6E73] dark:text-[#AEAEB2] hover:text-[#1C1C1E] dark:hover:text-white'
              }`}
            >
              <IconFileJson className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate tabular-nums">
                Dữ liệu ({records.length})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={folderTab === 'images'}
              onClick={() => setFolderTab('images')}
              title="Thư mục Images"
              className={`min-h-[38px] min-w-0 px-2 rounded-[10px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                folderTab === 'images'
                  ? 'bg-white dark:bg-[#1C1C1E] text-[#007070] dark:text-[#5EEAD4]'
                  : 'text-[#6E6E73] dark:text-[#AEAEB2] hover:text-[#1C1C1E] dark:hover:text-white'
              }`}
            >
              <IconFileImage className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate tabular-nums">
                Ảnh ({images.length})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={folderTab === 'info'}
              onClick={() => setFolderTab('info')}
              title="Backup_Info.json"
              className={`min-h-[38px] min-w-0 px-2 rounded-[10px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                folderTab === 'info'
                  ? 'bg-white dark:bg-[#1C1C1E] text-[#007070] dark:text-[#5EEAD4]'
                  : 'text-[#6E6E73] dark:text-[#AEAEB2] hover:text-[#1C1C1E] dark:hover:text-white'
              }`}
            >
              <IconInfo className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Thông tin</span>
            </button>
          </div>
        </div>

        {/* Dedicated Internal Scrollable Flat Canvas */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#F2F2F7] dark:bg-[#000000] p-3.5 sm:p-4 space-y-3">
          {folderNotice && (
            <div className="rounded-[14px] border border-[#34C759]/25 bg-[#34C759]/10 px-3.5 py-2.5 text-xs text-[#1E8E3E] dark:text-[#6EE792] flex items-start gap-2">
              <IconSuccess className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1 leading-relaxed">{folderNotice}</span>
            </div>
          )}

          {folderError && (
            <div className="rounded-[14px] border border-[#FF3B30]/25 bg-[#FF3B30]/10 px-3.5 py-2.5 text-xs text-[#D70015] dark:text-[#FF857D] flex items-start gap-2">
              <IconError className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1 leading-relaxed">{folderError}</span>
            </div>
          )}

          {folderTab === 'database' &&
            (records.length === 0 ? (
              <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-8 text-center space-y-2">
                <IconFileJson className="w-7 h-7 mx-auto text-[#8E8E93]" />
                <div className="text-xs font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
                  Thư mục Database/ hiện đang trống.
                </div>
              </div>
            ) : (
              <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                {records.map((rec) => {
                  const createdText = new Date(rec.createdAt).toLocaleString(
                    'vi-VN',
                    {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    }
                  );

                  return (
                    <div
                      key={rec.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <IconTile tone="brand" size="md" flat>
                          <IconFileJson className="w-4 h-4" />
                        </IconTile>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-[#1C1C1E] dark:text-white font-mono truncate">
                              Database/{rec.fileName}
                            </span>
                            {rec.encrypted && (
                              <IconLock
                                aria-label="Đã mã hóa AES-256"
                                className="w-3.5 h-3.5 text-[#C26A00] dark:text-[#FFC062] shrink-0"
                              />
                            )}
                          </div>
                          <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span>{createdText}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.receiptCount} biên lai</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatBytes(rec.byteSize)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setCopiedJsonModal(false);
                            setJsonModalRecord({
                              fileName: rec.fileName,
                              jsonText: rec.jsonText,
                            });
                          }}
                          aria-label={`Xem JSON ${rec.fileName}`}
                          title="Xem nội dung JSON"
                          className="min-h-[42px] min-w-[42px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-95 text-[#3A3A3C] dark:text-[#D1D1D6] flex items-center justify-center transition-all"
                        >
                          <IconEye className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRestoreFromRecord(rec)}
                          aria-label={`Khôi phục ${rec.fileName}`}
                          title="Khôi phục bản sao lưu này"
                          className="min-h-[42px] min-w-[42px] rounded-xl bg-[#008080]/12 hover:bg-[#008080]/20 active:scale-95 text-[#007070] dark:text-[#5EEAD4] flex items-center justify-center transition-all"
                        >
                          <IconRestore className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => shareJsonRecord(rec)}
                          aria-label={`Chia sẻ ${rec.fileName}`}
                          title="Chia sẻ qua Drive / Zalo"
                          className="min-h-[42px] min-w-[42px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-95 text-[#3A3A3C] dark:text-[#D1D1D6] flex items-center justify-center transition-all"
                        >
                          <IconShare className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            downloadJsonText(rec.jsonText, rec.fileName)
                          }
                          aria-label={`Tải về ${rec.fileName}`}
                          title="Tải tệp JSON"
                          className="min-h-[42px] min-w-[42px] rounded-xl bg-[#008080] hover:bg-[#006a6a] active:scale-95 text-white flex items-center justify-center transition-all"
                        >
                          <IconDownload className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

          {folderTab === 'images' && (
            <div className="space-y-3">
              {((permState?.androidBridgeAvailable &&
                permState.androidStorageGranted === false) ||
                (permState?.folderLinked &&
                  permState.folderPermission !== 'granted')) && (
                <div className="rounded-[16px] border border-[#FF9500]/30 bg-[#FF9500]/12 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    <IconWarning className="w-4 h-4 text-[#C26A00] dark:text-[#FFC062] mt-0.5 shrink-0" />
                    <p className="text-[11px] text-[#8F4F00] dark:text-[#FFD699] leading-relaxed">
                      Cần quyền ghi/xoá thư mục thiết bị để đồng bộ xoá bản sao
                      ảnh trên bộ nhớ ngoài.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestReadWritePermission}
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.12] text-[11px] font-semibold text-[#1C1C1E] dark:text-white active:scale-95 shrink-0 transition-all"
                  >
                    Cấp quyền
                  </button>
                </div>
              )}

              {images.length === 0 ? (
                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-8 text-center space-y-2">
                  <IconFileImage className="w-7 h-7 mx-auto text-[#8E8E93]" />
                  <div className="text-xs font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
                    Thư mục Images/ hiện chưa có ảnh hóa đơn nào.
                  </div>
                </div>
              ) : (
                <>
                  {/* Flat Selection Action Toolbar */}
                  <div className="rounded-[16px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-2 flex items-center justify-between gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleToggleSelectAllImages}
                      className="min-h-[42px] px-2.5 rounded-xl hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E] flex items-center gap-2 text-xs font-semibold text-[#1C1C1E] dark:text-white transition-colors"
                    >
                      {allImagesSelected ? (
                        <IconCheckSquare className="w-4 h-4 text-[#FF3B30]" />
                      ) : (
                        <IconSquare className="w-4 h-4 text-[#8E8E93]" />
                      )}
                      <span>
                        {allImagesSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                      </span>
                      <span className="text-[11px] font-normal text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums">
                        ({selectedImages.length}/{images.length}
                        {selectedImages.length > 0
                          ? ` · ${formatBytes(selectedImagesBytes)}`
                          : ''}
                        )
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={selectedImages.length === 0 || isDeletingImages}
                      onClick={() => setPendingImageDelete(selectedImages)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#FF3B30] hover:bg-[#D70015] disabled:bg-[#E5E5EA] dark:disabled:bg-[#2C2C2E] disabled:text-[#8E8E93] text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shrink-0"
                    >
                      <IconDelete className="w-4 h-4" />
                      <span>
                        {selectedImages.length > 0
                          ? `Xoá (${selectedImages.length})`
                          : 'Xoá đã chọn'}
                      </span>
                    </button>
                  </div>

                  {/* Flat Grouped Image List */}
                  <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                    {images.map((img) => {
                      const isSelected = selectedImagePathSet.has(img.path);
                      return (
                        <div
                          key={img.path}
                          className={`p-2.5 sm:px-3.5 flex items-center justify-between gap-2 transition-colors ${
                            isSelected ? 'bg-[#FF3B30]/[0.06]' : ''
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => handleToggleSelectImage(img.path)}
                              aria-label={`Chọn ${img.path}`}
                              aria-pressed={isSelected}
                              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E] shrink-0 transition-colors"
                            >
                              {isSelected ? (
                                <IconCheckSquare className="w-5 h-5 text-[#FF3B30]" />
                              ) : (
                                <IconSquare className="w-5 h-5 text-[#8E8E93]" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setPreviewImageRecord(img)}
                              title="Nhấn để xem ảnh"
                              className="min-w-0 flex-1 min-h-[44px] px-1.5 rounded-xl hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E] flex items-center gap-2.5 text-left transition-colors"
                            >
                              <IconTile tone="brand" size="sm" flat>
                                <IconFileImage className="w-3.5 h-3.5" />
                              </IconTile>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#1C1C1E] dark:text-white font-mono truncate">
                                  {img.path}
                                </div>
                                <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums">
                                  {formatBytes(img.byteSize)} · JPEG
                                </div>
                              </div>
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setPreviewImageRecord(img)}
                              aria-label={`Xem ${img.path}`}
                              title="Xem ảnh"
                              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-95 text-[#3A3A3C] dark:text-[#D1D1D6] flex items-center justify-center transition-all shrink-0"
                            >
                              <IconEye className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setPendingImageDelete([img])}
                              title="Xoá ảnh này"
                              aria-label={`Xoá ${img.path}`}
                              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#FF3B30]/10 hover:bg-[#FF3B30]/20 active:scale-95 text-[#D70015] dark:text-[#FF857D] flex items-center justify-center transition-all shrink-0"
                            >
                              <IconDelete className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {folderTab === 'info' && infoJsonPreview && (
            <div className="space-y-3">
              {/* Apple iOS Key-Value Summary Table */}
              <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#6E6E73] dark:text-[#AEAEB2]">
                    Thư mục lưu trữ
                  </span>
                  <span className="text-xs font-semibold text-[#1C1C1E] dark:text-white font-mono truncate">
                    {backupSettings.folderLabel}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#6E6E73] dark:text-[#AEAEB2]">
                    Số bản sao lưu JSON
                  </span>
                  <span className="text-xs font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    {records.length} tệp ({formatBytes(databaseTotalBytes)})
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#6E6E73] dark:text-[#AEAEB2]">
                    Tổng ảnh hóa đơn
                  </span>
                  <span className="text-xs font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    {images.length} ảnh ({formatBytes(totalUsedBytes - databaseTotalBytes)})
                  </span>
                </div>
              </div>

              {/* Raw Metadata JSON */}
              <pre className="rounded-[18px] bg-[#1C1C1E] dark:bg-[#141416] border border-black/[0.08] dark:border-white/[0.1] text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
                {JSON.stringify(infoJsonPreview, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </AppPopup>

      {/* Popup xem ảnh hóa đơn căn giữa */}
      <BackupImagePreviewModal
        imageRecord={previewImageRecord}
        images={images}
        onSelectImage={(rec) => setPreviewImageRecord(rec)}
        onClose={() => setPreviewImageRecord(null)}
        onDelete={(rec) => setPendingImageDelete([rec])}
        isDeleteDialogOpen={Boolean(
          pendingImageDelete && pendingImageDelete.length > 0
        )}
      />

      {/* Modal Xác nhận xoá ảnh hóa đơn (Flat iOS Centered Popup) */}
      <AppConfirmPopup
        isOpen={Boolean(pendingImageDelete && pendingImageDelete.length > 0)}
        onCancel={() => setPendingImageDelete(null)}
        onConfirm={handleConfirmDeleteImages}
        zIndexClass="z-[80]"
        tone="danger"
        surface="flat"
        icon={<IconDelete className="w-5 h-5" />}
        title="Xoá ảnh hóa đơn"
        description="Bạn có chắc chắn muốn xoá ảnh hóa đơn đã chọn không?"
        details={
          pendingImageDelete && (
            <div className="space-y-1 text-left">
              <div className="text-xs font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                {pendingImageDelete.length} ảnh · {formatBytes(pendingDeleteBytes)}
              </div>
              <div className="space-y-0.5">
                {pendingImageDelete.slice(0, 3).map((item) => (
                  <div
                    key={item.path}
                    className="text-[11px] font-mono text-[#6E6E73] dark:text-[#AEAEB2] truncate"
                  >
                    {item.path}
                  </div>
                ))}
                {pendingImageDelete.length > 3 && (
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                    …và {pendingImageDelete.length - 3} ảnh khác
                  </div>
                )}
              </div>
            </div>
          )
        }
        note="Chỉ xoá tệp ảnh trong thư mục sao lưu. Hóa đơn gốc, lịch sử chuyến đi và các bản sao lưu JSON vẫn được giữ nguyên."
        confirmLabel="Xoá ảnh"
        cancelLabel="Hủy"
        isLoading={isDeletingImages}
        loadingLabel="Đang xoá..."
      />

      {/* Modal Xem & Sao chép trực tiếp nội dung JSON (Flat iOS Centered Popup) */}
      <AppPopup
        isOpen={Boolean(jsonModalRecord)}
        onClose={() => setJsonModalRecord(null)}
        variant="center"
        surface="flat"
        size="xl"
        zIndexClass="z-[72]"
        title={
          jsonModalRecord ? (
            <span className="font-mono text-sm">{jsonModalRecord.fileName}</span>
          ) : (
            'Nội dung JSON'
          )
        }
        subtitle="Sao chép toàn bộ nội dung hoặc lưu về thiết bị"
        icon={<IconFileJson className="w-4 h-4" />}
        bodyClassName="bg-[#F2F2F7] dark:bg-[#000000] p-3.5 sm:p-4"
        footer={
          jsonModalRecord && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      jsonModalRecord.jsonText
                    );
                    setCopiedJsonModal(true);
                    window.setTimeout(() => setCopiedJsonModal(false), 1800);
                  } catch {
                    // Ignore clipboard errors
                  }
                }}
                className="min-h-[44px] rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs sm:text-sm font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
              >
                {copiedJsonModal ? (
                  <>
                    <IconCheck className="w-4 h-4 text-[#007070] dark:text-[#5EEAD4]" />
                    <span className="text-[#007070] dark:text-[#5EEAD4]">
                      Đã chép JSON
                    </span>
                  </>
                ) : (
                  <>
                    <IconCopy className="w-4 h-4" />
                    <span>Sao chép JSON</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadJsonText(
                    jsonModalRecord.jsonText,
                    jsonModalRecord.fileName
                  )
                }
                className="min-h-[44px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
              >
                <IconDownload className="w-4 h-4" />
                <span>Lưu tệp về máy</span>
              </button>
            </div>
          )
        }
      >
        {jsonModalRecord && (
          <pre className="rounded-[18px] bg-[#1C1C1E] dark:bg-[#141416] border border-black/[0.08] dark:border-white/[0.1] text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {jsonModalRecord.jsonText}
          </pre>
        )}
      </AppPopup>

      {/* Unified Flat iOS Confirmation Popup for Restore / Delete / Migrate */}
      <AppConfirmPopup
        isOpen={Boolean(confirmDialog)}
        onCancel={() => {
          if (!isConfirmRunning) setConfirmDialog(null);
        }}
        onConfirm={async () => {
          if (!confirmDialog || isConfirmRunning) return;
          setIsConfirmRunning(true);
          try {
            await confirmDialog.onConfirm();
          } finally {
            setIsConfirmRunning(false);
            setConfirmDialog(null);
          }
        }}
        zIndexClass="z-[85]"
        tone={confirmDialog?.tone || 'brand'}
        surface="flat"
        icon={confirmDialog?.icon}
        title={confirmDialog?.title || ''}
        description={confirmDialog?.description || ''}
        details={confirmDialog?.details}
        note={confirmDialog?.note}
        confirmLabel={confirmDialog?.confirmLabel || 'Đồng ý'}
        cancelLabel={confirmDialog?.cancelLabel || 'Hủy'}
        isLoading={isConfirmRunning}
        loadingLabel="Đang thực hiện..."
      />
    </div>
  );
};
