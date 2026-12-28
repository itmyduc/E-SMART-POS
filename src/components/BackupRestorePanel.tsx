import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BackupImagePreviewModal } from './BackupImagePreviewModal';
import { GoogleDriveBackupSection } from './GoogleDriveBackupSection';
import { AppConfirmPopup, AppPopup } from './ui/AppPopup';
import { useAppNotify } from './ui/AppNotificationProvider';
import {
  type AppIconComponent,
  IconArchive,
  IconCalendar,
  IconCalendarClock,
  IconCalendarRange,
  IconCalendarWeek,
  IconCheck,
  IconCheckSquare,
  IconChevronDown,
  IconClose,
  IconCloudCheck,
  IconCloudOff,
  IconCopy,
  IconDatabaseBackup,
  IconDelete,
  IconDownload,
  IconError,
  IconEye,
  IconEyeOff,
  IconFileExport,
  IconFileImage,
  IconFileJson,
  IconFolder,
  IconFolderCheck,
  IconHistory,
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
  IconSun,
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
  getSessionBackupPassword,
  hasNativeSafPicker,
  isDirectoryPickerSupported,
  listBackupRecords,
  listStoredImages,
  mapNativeSafStatusToPermissionState,
  migrateLegacyBackupFolderToNew,
  openNativeSafDirectoryPicker,
  parseAndValidateBackupJson,
  pickAndSaveBackupDirectory,
  querySystemStoragePermission,
  readBackupFilesFromSystemFolder,
  requestSystemFolderReadWritePermission,
  saveRestoredImageRecords,
  setSessionBackupPassword,
  subscribeSafFolderStatus,
  verifySystemFolderReadWriteAccess,
} from '../utils/backupManager';
import { getInMemoryDriveAccessToken } from '../utils/googleDriveAuth';
import { fetchMissingDriveReceiptImages } from '../utils/googleDriveBackup';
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
  const notify = useAppNotify();
  const [records, setRecords] = useState<BackupRecord[]>([]);
  const [images, setImages] = useState<StoredImageRecord[]>([]);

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
  const [folderQuery, setFolderQuery] = useState('');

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

  // Lightweight UI feedback states for buttons (does not affect backup logic)
  const [backupBtnFeedback, setBackupBtnFeedback] = useState<'idle' | 'success' | 'error'>('idle');
  const [syncBtnFeedback, setSyncBtnFeedback] = useState<'idle' | 'success' | 'error'>('idle');
  const [shareBtnFeedback, setShareBtnFeedback] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [permBtnFeedback, setPermBtnFeedback] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [rowShareFeedback, setRowShareFeedback] = useState<{ id: string; state: 'loading' | 'success' | 'error' } | null>(null);
  const [rowDownloadFeedback, setRowDownloadFeedback] = useState<{ id: string; state: 'loading' | 'success' | 'error' } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingDriveFolderIdRef = useRef<string | null>(null);
  const backupSettingsRef = useRef(backupSettings);
  const onUpdateBackupSettingsRef = useRef(onUpdateBackupSettings);
  const notifyRef = useRef(notify);
  backupSettingsRef.current = backupSettings;
  onUpdateBackupSettingsRef.current = onUpdateBackupSettings;
  notifyRef.current = notify;

  const dirPickerSupported = isDirectoryPickerSupported();

  const flashFeedback = (
    setter: React.Dispatch<React.SetStateAction<'idle' | 'success' | 'error'>>,
    state: 'success' | 'error'
  ) => {
    setter(state);
    window.setTimeout(() => setter('idle'), 2000);
  };

  const refreshVault = async () => {
    const [bkp, imgs, pState] = await Promise.all([
      listBackupRecords(),
      listStoredImages(),
      querySystemStoragePermission(),
    ]);
    setRecords(bkp);
    setImages(imgs);
    setPermState(pState);
    const info = await buildBackupInfoJson(bkp, backupSettingsRef.current.folderLabel);
    setInfoJsonPreview(info);
  };

  useEffect(() => {
    refreshVault();
  }, [backupVersionTick, backupSettings.folderLabel]);

  // Real-time SAF status sync from Android Native Bridge (onActivityResult & onResume) — zero reload
  useEffect(() => {
    const unsubscribe = subscribeSafFolderStatus((payload) => {
      const nextState = mapNativeSafStatusToPermissionState(payload);
      setPermState(nextState);

      const preferredLabel = payload.displayPath || payload.folderName;
      if (payload.event === 'granted' && preferredLabel) {
        const nextLabel = formatBackupFolderLabel(preferredLabel);
        if (nextLabel !== backupSettingsRef.current.folderLabel) {
          onUpdateBackupSettingsRef.current({
            ...backupSettingsRef.current,
            folderLabel: nextLabel,
          });
        }
        const okMsg =
          payload.message ||
          `Đã liên kết thư mục "${preferredLabel}" với đầy đủ quyền đọc & ghi.`;
        notifyRef.current.success(okMsg, {
          title: 'Đã liên kết thư mục',
          icon: <IconFolderCheck className="w-5 h-5" />,
          dedupeKey: 'saf-folder-linked',
        });
      } else if (payload.event === 'error' && payload.selectionError) {
        const errMsg =
          payload.message || 'Không thể liên kết thư mục đã chọn.';
        void notifyRef.current.error(errMsg, {
          title: 'Lỗi liên kết thư mục',
          dedupeKey: 'saf-folder-error',
        });
      } else if (payload.event === 'resume' && payload.status === 'linked' && preferredLabel) {
        // Silently sync folder label if recovered after Settings return, no prompt
        const nextLabel = formatBackupFolderLabel(preferredLabel);
        if (
          backupSettingsRef.current.folderLabel === 'Documents/E-SMART_POS/Backup' &&
          nextLabel !== backupSettingsRef.current.folderLabel
        ) {
          onUpdateBackupSettingsRef.current({
            ...backupSettingsRef.current,
            folderLabel: nextLabel,
          });
        }
      }
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void querySystemStoragePermission().then((pState) => {
          setPermState(pState);
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const databaseTotalBytes = useMemo(
    () => records.reduce((s, r) => s + r.byteSize, 0),
    [records]
  );

  const totalUsedBytes = useMemo(() => {
    const imgBytes = images.reduce((s, i) => s + i.byteSize, 0);
    return databaseTotalBytes + imgBytes;
  }, [databaseTotalBytes, images]);

  const filteredFolderRecords = useMemo(() => {
    const q = folderQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((rec) => {
      const dateStr = new Date(rec.createdAt)
        .toLocaleString('vi-VN')
        .toLowerCase();
      return (
        rec.fileName.toLowerCase().includes(q) ||
        dateStr.includes(q) ||
        (rec.encrypted ? 'mã hóa aes' : 'thường').includes(q) ||
        (rec.trigger === 'manual' ? 'thủ công' : 'tự động').includes(q)
      );
    });
  }, [records, folderQuery]);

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
    if (nextEnabled) {
      void notify.modal({
        kind: 'success',
        title: 'Đã bật sao lưu tự động',
        message:
          'E-SMART POS sẽ tự động sao lưu dữ liệu theo chu kỳ bạn đã thiết lập.',
        note: `Chu kỳ hiện tại: mỗi ${backupSettings.intervalDays} ngày · Lưu giữ tối đa ${backupSettings.retentionCount} bản.`,
        icon: <IconCloudCheck className="w-7 h-7" />,
        iconTone: 'emerald',
        acknowledgeLabel: 'Đã hiểu',
        dedupeKey: 'auto-backup-toggle',
      });
    } else {
      void notify.modal({
        kind: 'info',
        title: 'Đã tắt sao lưu tự động',
        message:
          'Ứng dụng sẽ tạm dừng tự động sao lưu định kỳ. Bạn vẫn có thể tạo bản sao lưu thủ công bất kỳ lúc nào.',
        icon: <IconCloudOff className="w-7 h-7" />,
        iconTone: 'neutral',
        tone: 'neutral',
        acknowledgeLabel: 'Đã hiểu',
        dedupeKey: 'auto-backup-toggle',
      });
    }
  };

  const handleSelectInterval = (days: BackupIntervalDays) => {
    onUpdateBackupSettings({ ...backupSettings, intervalDays: days });
    notify.success(`Đã cập nhật chu kỳ sao lưu: mỗi ${days} ngày.`, {
      title: 'Đã lưu chu kỳ sao lưu',
      icon: <IconCalendarClock className="w-5 h-5" />,
      dedupeKey: 'backup-interval',
    });
  };

  const handleSelectRetention = (count: BackupRetentionCount) => {
    onUpdateBackupSettings({ ...backupSettings, retentionCount: count });
    notify.success(`Hệ thống sẽ giữ lại tối đa ${count} bản sao lưu gần nhất.`, {
      title: 'Đã cập nhật lưu giữ',
      icon: <IconArchive className="w-5 h-5" />,
      dedupeKey: 'backup-retention',
    });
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
    notify.toast({
      kind: nextProtected ? 'success' : 'info',
      title: nextProtected ? 'Đã bật mã hóa AES-256' : 'Đã tắt mã hóa mật khẩu',
      message: nextProtected
        ? 'Hãy nhập và lưu mật khẩu bảo vệ bên dưới trước khi sao lưu.'
        : 'Các bản sao lưu mới sẽ không yêu cầu mật khẩu giải mã.',
      icon: <IconLock className="w-5 h-5" />,
      iconTone: nextProtected ? 'amber' : 'neutral',
      dedupeKey: 'backup-aes-toggle',
    });
  };

  const handleSaveSessionPassword = () => {
    const trimmed = passwordInput.trim();
    if (trimmed.length < 4) {
      void notify.warning('Mật khẩu bảo vệ sao lưu cần ít nhất 4 ký tự.', {
        title: 'Mật khẩu quá ngắn',
        singleButton: true,
        acknowledgeLabel: 'Đã hiểu',
        dedupeKey: 'backup-pw-short',
      });
      return;
    }
    setSessionBackupPassword(trimmed);
    notify.success('Đã kích hoạt mật khẩu mã hóa AES-256 cho phiên sao lưu này.', {
      title: 'Đã lưu mật khẩu',
      icon: <IconLock className="w-5 h-5" />,
      dedupeKey: 'backup-pw-saved',
    });
  };

  const handleChooseFolder = async () => {
    if (hasNativeSafPicker()) {
      setPermBtnFeedback('loading');
      try {
        const res = await openNativeSafDirectoryPicker();
        const nextState = mapNativeSafStatusToPermissionState(res);
        setPermState(nextState);
        if (res.cancelled) {
          setPermBtnFeedback('idle');
          if (res.status === 'linked') {
            notify.info(
              `Đã hủy đổi thư mục — vẫn giữ nguyên liên kết "${res.displayPath || res.folderName}".`,
              {
                title: 'Giữ nguyên thư mục',
                icon: <IconFolder className="w-5 h-5" />,
                dedupeKey: 'choose-folder-cancel',
              }
            );
          }
          return;
        }
        if (res.status === 'linked' && !res.selectionError) {
          const nextLabel = formatBackupFolderLabel(
            res.displayPath || res.folderName
          );
          onUpdateBackupSettings({
            ...backupSettings,
            folderLabel: nextLabel,
          });
          notify.success(
            res.message ||
              `Đã liên kết thư mục "${res.displayPath || res.folderName}" với đầy đủ quyền đọc & ghi.`,
            {
              title: 'Đã liên kết thư mục',
              icon: <IconFolderCheck className="w-5 h-5" />,
              dedupeKey: 'saf-folder-linked',
            }
          );
          setPermBtnFeedback('success');
          window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
        } else {
          const msg =
            res.message ||
            'Thư mục vừa chọn không có đủ quyền đọc/ghi. Vui lòng chọn thư mục khác trong Bộ nhớ trong.';
          void notify.error(msg, {
            title: 'Thư mục không hợp lệ',
            dedupeKey: 'choose-folder-err',
          });
          setPermBtnFeedback('error');
          window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Không thể mở trình chọn thư mục hệ thống Android.';
        void notify.error(msg, {
          title: 'Lỗi chọn thư mục',
          dedupeKey: 'choose-folder-err',
        });
        setPermBtnFeedback('error');
        window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
      }
      return;
    }

    if (!dirPickerSupported) {
      void notify.warning(
        'Trình duyệt / WebView này chưa hỗ trợ chọn thư mục trực tiếp (SAF). Bạn vẫn có thể tải về và nhập file JSON bình thường.',
        {
          title: 'Không hỗ trợ chọn thư mục SAF',
          singleButton: true,
          acknowledgeLabel: 'Đã hiểu',
          dedupeKey: 'choose-folder-unsupported',
        }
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
      notify.success(
        `Đã liên kết thư mục "${nextLabel}" với quyền đọc & ghi file trực tiếp.`,
        {
          title: 'Đã liên kết thư mục',
          icon: <IconFolderCheck className="w-5 h-5" />,
          dedupeKey: 'saf-folder-linked',
        }
      );
    } catch (err) {
      void notify.error(
        err instanceof Error ? err.message : 'Không thể chọn thư mục lưu.',
        {
          title: 'Không thể chọn thư mục',
          dedupeKey: 'choose-folder-err',
        }
      );
    }
  };

  const handleVerifyFolderAccess = async () => {
    setPermBtnFeedback('loading');
    try {
      const verified = await verifySystemFolderReadWriteAccess();
      setPermState(verified);
      if (verified.folderLinkStatus === 'linked') {
        const msg =
          verified.statusMessage ||
          `Thư mục "${verified.folderPath || verified.folderName}" đang hoạt động tốt với đầy đủ quyền đọc & ghi.`;
        notify.success(msg, {
          title: 'Quyền thư mục hợp lệ',
          icon: <IconFolderCheck className="w-5 h-5" />,
          dedupeKey: 'verify-folder-ok',
        });
        setPermBtnFeedback('success');
        window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
      } else {
        const msg =
          verified.statusMessage ||
          'Mất quyền truy cập thư mục đã liên kết. Vui lòng nhấn "Cấp lại quyền".';
        void notify.warning(msg, {
          title: 'Mất quyền truy cập',
          singleButton: true,
          acknowledgeLabel: 'Đã hiểu',
          dedupeKey: 'verify-folder-lost',
        });
        setPermBtnFeedback('error');
        window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể kiểm tra quyền đọc/ghi của thư mục.';
      void notify.error(msg, {
        title: 'Kiểm tra quyền thất bại',
        dedupeKey: 'verify-folder-err',
      });
      setPermBtnFeedback('error');
      window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
    }
  };

  const handleRequestReadWritePermission = async () => {
    setPermBtnFeedback('loading');
    try {
      const res = await requestSystemFolderReadWritePermission();
      if (res.cancelled) {
        await refreshVault();
        setPermBtnFeedback('idle');
        if (res.granted) {
          notify.success(res.message, {
            title: 'Đã cấp quyền đọc & ghi',
            icon: <IconFolderCheck className="w-5 h-5" />,
            dedupeKey: 'req-perm-ok',
          });
        }
        return;
      }
      if (res.granted && (res.folderPath || res.folderName)) {
        onUpdateBackupSettings({
          ...backupSettings,
          folderLabel: formatBackupFolderLabel(res.folderPath || res.folderName),
        });
      }
      await refreshVault();
      if (res.granted) {
        notify.success(res.message, {
          title: 'Đã cấp quyền đọc & ghi',
          icon: <IconFolderCheck className="w-5 h-5" />,
          dedupeKey: 'req-perm-ok',
        });
        setPermBtnFeedback('success');
        window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
      } else {
        void notify.error(res.message, {
          title: 'Chưa được cấp quyền',
          dedupeKey: 'req-perm-err',
        });
        setPermBtnFeedback('error');
        window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể yêu cầu quyền đọc/ghi thư mục hệ thống.';
      void notify.error(msg, {
        title: 'Lỗi cấp quyền thư mục',
        dedupeKey: 'req-perm-err',
      });
      setPermBtnFeedback('error');
      window.setTimeout(() => setPermBtnFeedback('idle'), 2000);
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
        notify.success(
          `Đã xoá ${res.deletedCount} ảnh hóa đơn khỏi thư mục sao lưu (giải phóng ${formatBytes(res.freedBytes)}).`,
          {
            title: 'Đã xóa ảnh hóa đơn',
            icon: <IconDelete className="w-5 h-5" />,
            dedupeKey: 'delete-images-ok',
          }
        );
      }
      if (res.permissionWarning) {
        void notify.warning(res.permissionWarning, {
          title: 'Cảnh báo quyền thư mục',
          singleButton: true,
          acknowledgeLabel: 'Đã hiểu',
          dedupeKey: 'delete-images-perm-warn',
        });
      } else if (res.errors.length > 0) {
        void notify.error(res.errors[0], {
          title: 'Xóa ảnh gặp lỗi',
          dedupeKey: 'delete-images-err',
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể xoá ảnh hóa đơn đã chọn. Vui lòng thử lại.';
      void notify.error(msg, {
        title: 'Xóa ảnh thất bại',
        dedupeKey: 'delete-images-err',
      });
    } finally {
      setIsDeletingImages(false);
      setPendingImageDelete(null);
    }
  };

  const handleReadFromSystemFolder = async () => {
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
      notify.success(
        (res.importedCount > 0
          ? `Đã đọc thư mục hệ thống: tìm thấy ${res.totalFoundOnDisk} file JSON (${res.imageCountOnDisk} ảnh) và nạp thêm ${res.importedCount} bản sao lưu mới.`
          : `Đã kiểm tra thư mục hệ thống (${res.totalFoundOnDisk} file JSON, ${res.imageCountOnDisk} ảnh): dữ liệu trong ứng dụng đã đồng bộ đầy đủ.`) +
          legacySuffix,
        {
          title: 'Đồng bộ thành công',
          icon: <IconCloudCheck className="w-5 h-5" />,
          dedupeKey: 'sync-folder-ok',
        }
      );
      flashFeedback(setSyncBtnFeedback, 'success');
    } catch (err) {
      void notify.error(
        err instanceof Error
          ? err.message
          : 'Không thể đọc tệp từ thư mục hệ thống.',
        {
          title: 'Đồng bộ thất bại',
          dedupeKey: 'sync-folder-err',
        }
      );
      flashFeedback(setSyncBtnFeedback, 'error');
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
      icon: <IconFolder className="w-7 h-7" />,
      onConfirm: async () => {
        setIsMigratingLegacy(true);
        try {
          const res = await migrateLegacyBackupFolderToNew();
          await refreshVault();
          setLegacyDetected(null);
          notify.success(
            `Đã sao chép an toàn sang "${APP_STORAGE_FOLDER}": ${res.copiedBackups} bản sao lưu, ${res.copiedImages} ảnh (bỏ qua ${res.skippedBackups} JSON, ${res.skippedImages} ảnh đã có). Dữ liệu gốc trong "${LEGACY_STORAGE_FOLDER}" được giữ nguyên.`,
            {
              title: 'Chuyển dữ liệu hoàn tất',
              icon: <IconFolderCheck className="w-5 h-5" />,
              dedupeKey: 'migrate-legacy-ok',
            }
          );
        } catch (err) {
          void notify.error(
            err instanceof Error
              ? err.message
              : `Không thể sao chép dữ liệu từ "${LEGACY_STORAGE_FOLDER}" sang "${APP_STORAGE_FOLDER}".`,
            {
              title: 'Sao chép thất bại',
              dedupeKey: 'migrate-legacy-err',
            }
          );
        } finally {
          setIsMigratingLegacy(false);
        }
      },
    });
  };

  const handleManualBackupClick = async () => {
    if (backupSettings.passwordProtected && !getSessionBackupPassword()) {
      void notify.warning(
        'Bạn đang bật bảo vệ bằng mật khẩu. Vui lòng nhập và xác nhận mật khẩu trước khi sao lưu.',
        {
          title: 'Thiếu mật khẩu mã hóa',
          singleButton: true,
          acknowledgeLabel: 'Đã hiểu',
          dedupeKey: 'backup-need-pw',
        }
      );
      flashFeedback(setBackupBtnFeedback, 'error');
      return;
    }

    try {
      const created = await onRunManualBackup();
      await refreshVault();
      if (created) {
        notify.success(
          created.writtenToDeviceFolder
            ? `Đã sao lưu "${created.fileName}" (${created.receiptCount} biên lai, ${created.imageCount} ảnh) vào thư mục thiết bị và kho nội bộ.`
            : `Đã sao lưu thành công "${created.fileName}" (${created.receiptCount} biên lai, ${created.imageCount} ảnh · ${formatBytes(created.byteSize)}).`,
          {
            title: 'Đã sao lưu dữ liệu',
            icon: <IconDatabaseBackup className="w-5 h-5" />,
            dedupeKey: 'manual-backup-ok',
          }
        );
        flashFeedback(setBackupBtnFeedback, 'success');
      }
    } catch (err) {
      void notify.error(
        err instanceof Error
          ? err.message
          : 'Sao lưu thất bại. Vui lòng thử lại.',
        {
          title: 'Sao lưu thất bại',
          dedupeKey: 'manual-backup-err',
        }
      );
      flashFeedback(setBackupBtnFeedback, 'error');
    }
  };

  const downloadJsonText = async (
    jsonText: string,
    fileName: string,
    recordId?: string
  ): Promise<'ok' | 'cancelled' | 'error'> => {
    if (recordId) setRowDownloadFeedback({ id: recordId, state: 'loading' });
    try {
      const res = await downloadBackupJsonToDevice(jsonText, fileName);
      if (!res.cancelled) {
        notify.success(res.message, {
          title: 'Đã xuất tệp sao lưu',
          icon: <IconFileExport className="w-5 h-5" />,
          dedupeKey: `dl-json-${fileName}`,
        });
        if (recordId) {
          setRowDownloadFeedback({ id: recordId, state: 'success' });
          window.setTimeout(
            () => setRowDownloadFeedback((cur) => (cur?.id === recordId ? null : cur)),
            1800
          );
        }
        return 'ok';
      }
      if (recordId) {
        setRowDownloadFeedback(null);
      }
      return 'cancelled';
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Không thể tải tệp "${fileName}" về máy.`;
      void notify.error(msg, {
        title: 'Tải tệp thất bại',
        dedupeKey: `dl-json-err-${fileName}`,
      });
      if (recordId) {
        setRowDownloadFeedback({ id: recordId, state: 'error' });
        window.setTimeout(
          () => setRowDownloadFeedback((cur) => (cur?.id === recordId ? null : cur)),
          1800
        );
      }
      return 'error';
    }
  };

  const shareJsonRecord = async (
    record: BackupRecord
  ): Promise<'ok' | 'cancelled' | 'error'> => {
    const emitNotice = (msg: string) => {
      notify.success(msg, {
        title: 'Đã mở chia sẻ tệp',
        icon: <IconShare className="w-5 h-5" />,
        dedupeKey: `share-json-${record.id}`,
      });
    };
    const emitError = (msg: string) => {
      void notify.error(msg, {
        title: 'Chia sẻ thất bại',
        dedupeKey: `share-json-err-${record.id}`,
      });
    };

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
            emitNotice(
              `Đã mở trình chia sẻ Android cho "${record.fileName}" — chọn Google Drive, Zalo hoặc Tệp để lưu.`
            );
            return 'ok';
          }
          if (status.startsWith('ERR:')) {
            emitError(
              `Không thể chia sẻ tệp sao lưu trên Android: ${status.slice(4)}`
            );
            return 'error';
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
            emitNotice(
              `Đã mở trình chia sẻ Android cho "${record.fileName}" — chọn Google Drive, Zalo hoặc Tệp để lưu.`
            );
            return 'ok';
          }
          emitError(
            `Không thể mở trình chia sẻ Android cho "${record.fileName}".`
          );
          return 'error';
        }
      } catch (err) {
        emitError(
          err instanceof Error
            ? `Không thể chia sẻ bản sao lưu: ${err.message}`
            : `Không thể chia sẻ bản sao lưu "${record.fileName}".`
        );
        return 'error';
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
          emitNotice(
            `Đã mở trình chia sẻ tệp "${record.fileName}" — chọn Google Drive hoặc Zalo để lưu.`
          );
          return 'ok';
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
        }
      }
    }

    return await downloadJsonText(record.jsonText, record.fileName);
  };

  const handleShareLatest = async () => {
    setShareBtnFeedback('loading');
    try {
      let result: 'ok' | 'cancelled' | 'error' = 'cancelled';
      if (records.length > 0) {
        result = await shareJsonRecord(records[0]);
      } else {
        const created = await onRunManualBackup();
        await refreshVault();
        if (created) {
          result = await shareJsonRecord(created);
        }
      }
      if (result === 'cancelled') {
        setShareBtnFeedback('idle');
      } else {
        setShareBtnFeedback(result === 'ok' ? 'success' : 'error');
        window.setTimeout(() => setShareBtnFeedback('idle'), 1800);
      }
    } catch {
      setShareBtnFeedback('error');
      window.setTimeout(() => setShareBtnFeedback('idle'), 1800);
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
      icon: <IconDatabaseBackup className="w-7 h-7" />,
      onConfirm: async () => {
        onRestoreBackup({
          history: result.history,
          passengerDirectory: result.passengerDirectory,
          profile: result.driverProfile,
          paymentProfile: result.paymentProfile,
          paperWidth: result.paperWidth,
        });

        let restoredImgCount = 0;
        const driveFolderForRestore = pendingDriveFolderIdRef.current;
        pendingDriveFolderIdRef.current = null;
        const driveToken = getInMemoryDriveAccessToken();
        if (driveFolderForRestore && driveToken && result.imageFiles) {
          try {
            const currentImgs = await listStoredImages();
            const existingSet = new Set(currentImgs.map((i) => i.path));
            const downloaded = await fetchMissingDriveReceiptImages({
              token: driveToken,
              rootFolderId: driveFolderForRestore,
              imageFiles: result.imageFiles,
              existingPaths: existingSet,
            });
            if (downloaded.length > 0) {
              restoredImgCount = await saveRestoredImageRecords(downloaded);
              await refreshVault();
            }
          } catch {
            // Non-blocking image sync failure after JSON restore
          }
        }

        void notify.modal({
          kind: 'success',
          title: 'Khôi phục dữ liệu thành công',
          message: `Đã kiểm tra toàn vẹn và khôi phục thành công ${result.history.length} biên lai${
            restoredImgCount > 0 ? ` và ${restoredImgCount} ảnh` : ''
          } từ "${sourceLabel}".`,
          icon: <IconDatabaseBackup className="w-7 h-7" />,
          iconTone: 'emerald',
          acknowledgeLabel: 'Đã hiểu',
          dedupeKey: 'restore-success',
        });
      },
    });
    return true;
  };

  const handleRestoreFromDriveJson = async ({
    rawText,
    fileName,
    driveFolderId,
  }: {
    rawText: string;
    fileName: string;
    driveFolderId: string | null;
  }) => {
    pendingDriveFolderIdRef.current = driveFolderId;
    try {
      await performValidatedRestore(
        rawText,
        fileName,
        getSessionBackupPassword() || undefined
      );
    } catch (err) {
      if (err instanceof BackupNeedsPasswordError) {
        setPendingEncryptedRaw({ fileName, rawText });
        setRestorePassword('');
        setRestorePasswordError(null);
        return;
      }
      pendingDriveFolderIdRef.current = null;
      throw err;
    }
  };

  const handleRestoreFromRecord = async (record: BackupRecord) => {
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
      void notify.error(
        err instanceof Error
          ? err.message
          : 'Không thể khôi phục từ bản sao lưu này.',
        {
          title: 'Khôi phục thất bại',
          dedupeKey: 'restore-err',
        }
      );
    }
  };

  const handleImportJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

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
      void notify.error(
        err instanceof Error
          ? err.message
          : 'Tệp JSON không hợp lệ hoặc bị hỏng.',
        {
          title: 'Không thể đọc tệp sao lưu',
          dedupeKey: 'import-json-err',
        }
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
      icon: <IconDelete className="w-7 h-7" />,
      onConfirm: async () => {
        await deleteBackupRecord(record);
        await refreshVault();
        notify.success(`Đã xóa bản sao lưu "${record.fileName}".`, {
          title: 'Đã xóa bản sao lưu',
          icon: <IconDelete className="w-5 h-5" />,
          dedupeKey: `delete-rec-${record.id}`,
        });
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
      icon: <IconDelete className="w-7 h-7" />,
      onConfirm: async () => {
        await deleteBackupRecords(older);
        await refreshVault();
        setShowAllRecords(false);
        notify.success(
          `Đã dọn sạch ${older.length} bản sao lưu cũ và giữ lại bản mới nhất.`,
          {
            title: 'Đã dọn dẹp bản cũ',
            icon: <IconDelete className="w-5 h-5" />,
            dedupeKey: 'prune-old-backups',
          }
        );
      },
    });
  };

  const handleCopyChecksum = async (record: BackupRecord) => {
    try {
      await navigator.clipboard.writeText(record.checksumSha256);
      setCopiedChecksumId(record.id);
      notify.success('Đã sao chép mã kiểm tra SHA-256 vào bộ nhớ tạm.', {
        title: 'Đã sao chép',
        icon: <IconCopy className="w-5 h-5" />,
        dedupeKey: `copy-sha-${record.id}`,
      });
      window.setTimeout(() => setCopiedChecksumId(null), 1800);
    } catch {
      void notify.error('Không thể truy cập bộ nhớ tạm trên thiết bị này.', {
        title: 'Sao chép thất bại',
        dedupeKey: 'clipboard-err',
      });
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

  const retentionPct = Math.min(
    100,
    Math.round((records.length / backupSettings.retentionCount) * 100)
  );

  const folderLinkStatus = permState?.folderLinkStatus ?? 'unlinked';
  const linkedDisplayPath =
    permState?.folderPath || permState?.folderName || null;
  const isPermGranted = folderLinkStatus === 'linked';
  const isPermLost = folderLinkStatus === 'permission_lost';

  const permSummary =
    folderLinkStatus === 'linked'
      ? 'Đã liên kết'
      : folderLinkStatus === 'permission_lost'
        ? 'Mất quyền truy cập'
        : 'Chưa liên kết';

  const handleRowShare = async (rec: BackupRecord) => {
    setRowShareFeedback({ id: rec.id, state: 'loading' });
    try {
      const result = await shareJsonRecord(rec);
      if (result === 'cancelled') {
        setRowShareFeedback(null);
      } else {
        setRowShareFeedback({ id: rec.id, state: result === 'ok' ? 'success' : 'error' });
        window.setTimeout(
          () => setRowShareFeedback((cur) => (cur?.id === rec.id ? null : cur)),
          1800
        );
      }
    } catch {
      setRowShareFeedback({ id: rec.id, state: 'error' });
      window.setTimeout(
        () => setRowShareFeedback((cur) => (cur?.id === rec.id ? null : cur)),
        1800
      );
    }
  };

  return (
    <div className="space-y-3.5">
      {/* 1. Hero Tổng quan & Thanh thao tác nhanh (Apple iOS 28 Flat UI) */}
      <section className="rounded-[22px] bg-white border border-black/[0.06] overflow-hidden">
        {/* Header gọn: Tiêu đề + Trạng thái live */}
        <div className="px-4 py-3.5 sm:px-5 flex items-center justify-between gap-2 border-b border-black/[0.05]">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconTile tone="brand" size="md" flat className="rounded-[12px]">
              <IconStorage className="w-[18px] h-[18px]" />
            </IconTile>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-[#1C1C1E] truncate">
                Sao lưu dữ liệu
              </h2>
              <p className="text-[11px] text-[#6E6E73] truncate tabular-nums">
                {lastBackupFormatted}
              </p>
            </div>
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
              <IconError className="w-3.5 h-3.5 text-[#FF3B30]" />
            ) : (
              <StatusDot state={backupSettings.enabled ? 'online' : 'offline'} />
            )}
            <span
              className={
                backupSettings.lastStatus === 'error'
                  ? 'text-[#D70015]'
                  : backupSettings.enabled
                    ? 'text-[#007070]'
                    : 'text-[#8E8E93]'
              }
            >
              {statusText}
            </span>
          </span>
        </div>

        {/* Thống kê 4 chỉ số tinh gọn, chia hairline phẳng */}
        <div className="grid grid-cols-4 divide-x divide-black/[0.05] bg-[#FAFAFC]">
          <div className="py-3 px-2 sm:px-4 text-center">
            <div className="text-[15px] sm:text-base font-bold text-[#1C1C1E] tabular-nums leading-tight">
              {records.length}
            </div>
            <div className="text-[10.5px] text-[#6E6E73] mt-0.5 truncate">
              Bản lưu
            </div>
          </div>
          <div className="py-3 px-2 sm:px-4 text-center">
            <div className="text-[15px] sm:text-base font-bold text-[#007070] tabular-nums leading-tight truncate">
              {formatBytes(totalUsedBytes)}
            </div>
            <div className="text-[10.5px] text-[#6E6E73] mt-0.5 truncate">
              Dung lượng
            </div>
          </div>
          <div className="py-3 px-2 sm:px-4 text-center">
            <div className="text-[15px] sm:text-base font-bold text-[#1C1C1E] tabular-nums leading-tight">
              {history.length}
            </div>
            <div className="text-[10.5px] text-[#6E6E73] mt-0.5 truncate">
              Hóa đơn
            </div>
          </div>
          <div className="py-3 px-2 sm:px-4 text-center">
            <div className="text-[15px] sm:text-base font-bold text-[#1C1C1E] tabular-nums leading-tight">
              {images.length}
            </div>
            <div className="text-[10.5px] text-[#6E6E73] mt-0.5 truncate">
              Ảnh
            </div>
          </div>
        </div>

        {/* Khu vực thao tác chính & Dock 4 nút icon */}
        <div className="p-4 sm:p-5 space-y-3 border-t border-black/[0.05]">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleManualBackupClick}
              disabled={isBackingUp}
              aria-label="Tạo bản sao lưu ngay"
              className={`min-h-[48px] px-3 sm:px-4 rounded-[14px] text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.97] disabled:opacity-70 whitespace-nowrap ${
                backupBtnFeedback === 'success'
                  ? 'bg-[#34C759] text-white'
                  : backupBtnFeedback === 'error'
                    ? 'bg-[#FF3B30] text-white'
                    : 'bg-[#008080] hover:bg-[#006a6a] text-white'
              }`}
            >
              {isBackingUp ? (
                <IconLoading className="w-[18px] h-[18px] animate-spin" />
              ) : backupBtnFeedback === 'success' ? (
                <IconCheck className="w-[18px] h-[18px]" />
              ) : backupBtnFeedback === 'error' ? (
                <IconError className="w-[18px] h-[18px]" />
              ) : (
                <IconDownload className="w-[18px] h-[18px]" />
              )}
              <span className="truncate">
                {isBackingUp
                  ? 'Đang lưu...'
                  : backupBtnFeedback === 'success'
                    ? 'Đã sao lưu'
                    : backupBtnFeedback === 'error'
                      ? 'Thất bại'
                      : 'Sao lưu'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Khôi phục dữ liệu từ file JSON"
              className="min-h-[48px] px-3 sm:px-4 rounded-[14px] bg-[#008080]/10 hover:bg-[#008080]/15 text-[#007070] border border-[#008080]/20 text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.97] whitespace-nowrap"
            >
              <IconUpload className="w-[18px] h-[18px]" />
              <span className="truncate">Khôi phục</span>
            </button>
          </div>

          {/* Quick Icon Action Dock: 4 tác vụ phụ cân đối, ưu tiên icon */}
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleShareLatest}
              disabled={isBackingUp || shareBtnFeedback === 'loading'}
              aria-label="Chia sẻ bản sao lưu qua Drive hoặc Zalo"
              title="Chia sẻ Drive / Zalo"
              className={`min-h-[60px] px-1.5 rounded-[14px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-all duration-150 active:scale-[0.95] disabled:opacity-60 ${
                shareBtnFeedback === 'success'
                  ? 'bg-[#34C759]/12 text-[#1E8E3E]'
                  : shareBtnFeedback === 'error'
                    ? 'bg-[#FF3B30]/12 text-[#D70015]'
                    : 'bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E]'
              }`}
            >
              {shareBtnFeedback === 'loading' ? (
                <IconLoading className="w-[18px] h-[18px] text-[#008080] animate-spin" />
              ) : shareBtnFeedback === 'success' ? (
                <IconCheck className="w-[18px] h-[18px]" />
              ) : shareBtnFeedback === 'error' ? (
                <IconError className="w-[18px] h-[18px]" />
              ) : (
                <IconShare className="w-[18px] h-[18px] text-[#008080]" />
              )}
              <span className="truncate max-w-full">Chia sẻ</span>
            </button>

            <button
              type="button"
              onClick={handleChooseFolder}
              aria-label="Chọn thư mục lưu sao lưu"
              title="Chọn thư mục lưu"
              className="min-h-[60px] px-1.5 rounded-[14px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-all duration-150 active:scale-[0.95]"
            >
              <IconFolder className="w-[18px] h-[18px] text-[#008080]" />
              <span className="truncate max-w-full">Thư mục</span>
            </button>

            <button
              type="button"
              onClick={handleReadFromSystemFolder}
              disabled={isSyncingFolder}
              aria-label="Đồng bộ từ thư mục hệ thống"
              title="Đồng bộ từ thư mục máy"
              className={`min-h-[60px] px-1.5 rounded-[14px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-all duration-150 active:scale-[0.95] disabled:opacity-60 ${
                syncBtnFeedback === 'success'
                  ? 'bg-[#34C759]/12 text-[#1E8E3E]'
                  : syncBtnFeedback === 'error'
                    ? 'bg-[#FF3B30]/12 text-[#D70015]'
                    : 'bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E]'
              }`}
            >
              {isSyncingFolder ? (
                <IconRefresh className="w-[18px] h-[18px] text-[#008080] animate-spin" />
              ) : syncBtnFeedback === 'success' ? (
                <IconCheck className="w-[18px] h-[18px]" />
              ) : syncBtnFeedback === 'error' ? (
                <IconError className="w-[18px] h-[18px]" />
              ) : (
                <IconRefresh className="w-[18px] h-[18px] text-[#008080]" />
              )}
              <span className="truncate max-w-full">
                {isSyncingFolder ? 'Đang đọc' : 'Đồng bộ'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowFolderModal(true);
                void refreshVault();
              }}
              aria-label="Quản lý tệp sao lưu và ảnh"
              title="Mở cửa sổ Quản lý sao lưu"
              className="min-h-[60px] px-1.5 rounded-[14px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-all duration-150 active:scale-[0.95]"
            >
              <IconStorage className="w-[18px] h-[18px] text-[#3A3A3C]" />
              <span className="truncate max-w-full">Quản lý</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            className="hidden"
          />

          {/* Metadata đường dẫn phẳng, gọn một dòng */}
          <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-[#6E6E73]">
            <span className="min-w-0 truncate">
              <span className="font-mono text-[#3A3A3C]">
                {linkedDisplayPath || backupSettings.folderLabel}
              </span>
              {isPermGranted ? (
                <span className="text-[#1E8E3E] font-medium"> · Đã liên kết</span>
              ) : isPermLost ? (
                <span className="text-[#C26A00] font-medium"> · Mất quyền</span>
              ) : (
                <span className="text-[#8E8E93]"> · Chưa liên kết</span>
              )}
            </span>
            <span className="tabular-nums shrink-0 whitespace-nowrap">
              {formatVnd(totalRevenue)}
            </span>
          </div>
        </div>
      </section>

      {/* Thẻ gợi ý chuyển dữ liệu từ thư mục cũ (chỉ hiển thị khi phát hiện dữ liệu legacy) */}
      {legacyDetected && (
        <div className="rounded-[18px] border border-[#008080]/20 bg-white dark:bg-[#1C1C1E] px-3.5 py-3 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <IconTile tone="brand" size="md" flat className="rounded-[11px] shrink-0">
              <IconFolder className="w-4 h-4" />
            </IconTile>
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold text-[#1C1C1E] dark:text-white">
                Phát hiện dữ liệu trong thư mục cũ
              </div>
              <p className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] leading-snug">
                {legacyDetected.backupCount} file JSON · {legacyDetected.imageCount} ảnh tại{' '}
                <span className="font-mono">{LEGACY_STORAGE_FOLDER}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleMigrateLegacyFolder}
            disabled={isMigratingLegacy}
            className="min-h-[36px] px-3 rounded-[10px] bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors active:scale-[0.97]"
          >
            {isMigratingLegacy
              ? 'Đang chép...'
              : `Chuyển → ${APP_STORAGE_FOLDER}`}
          </button>
        </div>
      )}

      {/* Google Drive Cloud Backup Section */}
      <GoogleDriveBackupSection
        backupSettings={backupSettings}
        isBackingUp={isBackingUp}
        backupVersionTick={backupVersionTick}
        onUpdateBackupSettings={onUpdateBackupSettings}
        onRunManualBackup={onRunManualBackup}
        onRestoreFromDriveJson={handleRestoreFromDriveJson}
      />

      {/* 2. Tùy chọn sao lưu (Apple iOS Inset Grouped List) */}
      <section className="rounded-[22px] bg-white border border-black/[0.06] divide-y divide-black/[0.06] overflow-hidden">
        {/* Tự động sao lưu */}
        <div className="px-4 py-3 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <IconTile tone="brand" size="md" flat className="rounded-[11px]">
              <IconRefresh className="w-[17px] h-[17px]" />
            </IconTile>
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                Sao lưu tự động
              </h3>
              <p className="text-[11px] text-[#6E6E73] truncate">
                Định kỳ &amp; khi thêm dữ liệu
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={backupSettings.enabled}
            aria-label="Bật hoặc tắt sao lưu tự động"
            onClick={handleToggleAuto}
            className="min-h-[44px] flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] rounded-full"
          >
            <span
              className={`relative inline-flex h-[31px] w-[51px] items-center rounded-full transition-colors duration-200 ${
                backupSettings.enabled ? 'bg-[#008080]' : 'bg-[#E5E5EA]'
              }`}
            >
              <span
                className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                  backupSettings.enabled ? 'translate-x-[22px]' : 'translate-x-[2px]'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Chu kỳ & Số bản lưu giữ */}
        <div className="px-4 py-3.5 sm:px-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span
              role="img"
              aria-label="Chu kỳ sao lưu"
              title="Chu kỳ sao lưu"
              className="inline-flex shrink-0"
            >
              <IconTile tone="brand" size="md" flat className="rounded-[11px]">
                <IconCalendarClock className="w-[17px] h-[17px]" />
              </IconTile>
            </span>
            <div
              role="group"
              aria-label="Chu kỳ sao lưu tự động"
              className="grid grid-cols-4 gap-1.5 p-1 rounded-[14px] bg-[#F2F2F7] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.08] flex-1 max-w-[292px]"
            >
              {(
                [
                  { days: 1, label: '1 ngày', Icon: IconSun },
                  { days: 3, label: '3 ngày', Icon: IconCalendarRange },
                  { days: 7, label: '7 ngày', Icon: IconCalendarWeek },
                  { days: 30, label: '30 ngày', Icon: IconCalendar },
                ] as {
                  days: BackupIntervalDays;
                  label: string;
                  Icon: AppIconComponent;
                }[]
              ).map(({ days, label, Icon }) => {
                const isSelected = backupSettings.intervalDays === days;
                return (
                  <button
                    key={days}
                    type="button"
                    onClick={() => handleSelectInterval(days)}
                    aria-label={`Chu kỳ ${label}`}
                    aria-pressed={isSelected}
                    title={label}
                    data-backup-interval={days}
                    className={`relative min-h-[46px] rounded-[11px] px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 transition-all duration-200 active:scale-[0.95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]/50 ${
                      isSelected
                        ? 'bg-teal-50 dark:bg-teal-500/20 text-[#007070] dark:text-teal-300 border border-[#008080]/30 dark:border-teal-400/40 shadow-[0_1px_4px_rgba(0,128,128,0.14)]'
                        : 'bg-white/75 dark:bg-white/[0.04] text-[#6E6E73] dark:text-slate-400 border border-transparent hover:bg-white dark:hover:bg-white/[0.09] hover:text-[#1C1C1E] dark:hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#008080] dark:bg-teal-300"
                      />
                    )}
                    <Icon
                      active={isSelected}
                      className={`w-[15px] h-[15px] transition-transform duration-200 ${
                        isSelected ? 'scale-105' : ''
                      }`}
                    />
                    <span className="text-[11px] font-bold leading-none tabular-nums">
                      {days}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span
              role="img"
              aria-label="Số lượng bản sao lưu lưu giữ"
              title="Số lượng bản sao lưu lưu giữ"
              className="inline-flex shrink-0"
            >
              <IconTile tone="sky" size="md" flat className="rounded-[11px]">
                <IconHistory className="w-[17px] h-[17px]" />
              </IconTile>
            </span>
            <div
              role="group"
              aria-label="Số lượng bản sao lưu lưu giữ"
              className="grid grid-cols-3 gap-1.5 p-1 rounded-[14px] bg-[#F2F2F7] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.08] flex-1 max-w-[292px]"
            >
              {([7, 15, 30] as BackupRetentionCount[]).map((cnt) => {
                const isSelected = backupSettings.retentionCount === cnt;
                return (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => handleSelectRetention(cnt)}
                    aria-label={`Lưu giữ ${cnt} bản sao lưu`}
                    aria-pressed={isSelected}
                    title={`${cnt} bản sao lưu`}
                    data-backup-retention={cnt}
                    className={`relative min-h-[46px] rounded-[11px] px-1.5 py-1.5 flex flex-col items-center justify-center gap-0.5 transition-all duration-200 active:scale-[0.95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]/50 ${
                      isSelected
                        ? 'bg-teal-50 dark:bg-teal-500/20 text-[#007070] dark:text-teal-300 border border-[#008080]/30 dark:border-teal-400/40 shadow-[0_1px_4px_rgba(0,128,128,0.14)]'
                        : 'bg-white/75 dark:bg-white/[0.04] text-[#6E6E73] dark:text-slate-400 border border-transparent hover:bg-white dark:hover:bg-white/[0.09] hover:text-[#1C1C1E] dark:hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#008080] dark:bg-teal-300"
                      />
                    )}
                    <IconArchive
                      active={isSelected}
                      className={`w-[15px] h-[15px] transition-transform duration-200 ${
                        isSelected ? 'scale-105' : ''
                      }`}
                    />
                    <span className="text-[11px] font-bold leading-none tabular-nums">
                      {cnt}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Liên kết thư mục hệ thống & Quyền bộ nhớ (Android SAF) */}
        <div className="px-4 py-3.5 sm:px-5 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <IconTile
                tone={isPermGranted ? 'emerald' : isPermLost ? 'amber' : 'neutral'}
                size="md"
                flat
                className="rounded-[11px] shrink-0 mt-0.5"
              >
                <IconShield className="w-[17px] h-[17px]" />
              </IconTile>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                    Thư mục hệ thống
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                      isPermGranted
                        ? 'text-[#1E8E3E]'
                        : isPermLost
                          ? 'text-[#C26A00]'
                          : 'text-[#6E6E73]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                        isPermGranted
                          ? 'bg-[#34C759]'
                          : isPermLost
                            ? 'bg-[#FF9500]'
                            : 'bg-[#8E8E93]'
                      }`}
                    />
                    {permSummary}
                  </span>
                </div>
                <div className="text-[11px] text-[#6E6E73] truncate mt-0.5 font-mono">
                  {linkedDisplayPath
                    ? linkedDisplayPath
                    : dirPickerSupported
                      ? 'Chưa chọn thư mục (nhấn Chọn thư mục lưu trữ)'
                      : 'Trình duyệt không hỗ trợ SAF — lưu qua Downloads'}
                </div>
                {isPermLost && permState?.statusMessage && (
                  <p className="text-[11px] text-[#C26A00] leading-snug mt-1">
                    {permState.statusMessage}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={
                isPermGranted
                  ? handleVerifyFolderAccess
                  : handleRequestReadWritePermission
              }
              disabled={permBtnFeedback === 'loading'}
              className={`min-h-[40px] px-2.5 rounded-[11px] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.97] disabled:opacity-60 ${
                permBtnFeedback === 'success' || isPermGranted
                  ? 'bg-[#34C759]/12 text-[#1E8E3E] hover:bg-[#34C759]/20'
                  : permBtnFeedback === 'error'
                    ? 'bg-[#FF3B30]/12 text-[#D70015]'
                    : isPermLost
                      ? 'bg-[#FF9500]/16 text-[#9C5700] hover:bg-[#FF9500]/24'
                      : 'bg-[#1C1C1E] hover:bg-[#3A3A3C] text-white'
              }`}
            >
              {permBtnFeedback === 'loading' ? (
                <IconLoading className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : permBtnFeedback === 'success' || isPermGranted ? (
                <IconCheck className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <IconShield className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {isPermGranted
                  ? 'Kiểm tra quyền'
                  : isPermLost
                    ? 'Cấp lại quyền'
                    : 'Cấp quyền đọc/ghi'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleChooseFolder}
              disabled={permBtnFeedback === 'loading'}
              className="min-h-[40px] px-2.5 rounded-[11px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.97] disabled:opacity-60"
            >
              <IconFolder className="w-3.5 h-3.5 text-[#008080] shrink-0" />
              <span className="truncate">
                {isPermGranted || isPermLost
                  ? 'Thay đổi thư mục'
                  : 'Chọn thư mục lưu trữ'}
              </span>
            </button>
          </div>
        </div>

        {/* Bảo mật AES-256 */}
        <div className="px-4 py-3 sm:px-5 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <IconTile
                tone={backupSettings.passwordProtected ? 'amber' : 'neutral'}
                size="md"
                flat
                className="rounded-[11px]"
              >
                <IconLock className="w-[17px] h-[17px]" />
              </IconTile>
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                  Mã hóa AES-256
                </div>
                <div className="text-[11px] text-[#6E6E73] truncate">
                  Bảo vệ tệp sao lưu bằng mật khẩu
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={backupSettings.passwordProtected}
              aria-label="Bật hoặc tắt mã hóa mật khẩu AES-256"
              onClick={handleTogglePasswordProtection}
              className="min-h-[44px] flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] rounded-full"
            >
              <span
                className={`relative inline-flex h-[31px] w-[51px] items-center rounded-full transition-colors duration-200 ${
                  backupSettings.passwordProtected ? 'bg-[#008080]' : 'bg-[#E5E5EA]'
                }`}
              >
                <span
                  className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    backupSettings.passwordProtected
                      ? 'translate-x-[22px]'
                      : 'translate-x-[2px]'
                  }`}
                />
              </span>
            </button>
          </div>

          {backupSettings.passwordProtected && (
            <div className="flex items-center gap-2 pt-0.5">
              <div className="relative flex-1 min-w-0">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Mật khẩu (>= 4 ký tự)"
                  className="w-full min-h-[42px] rounded-[12px] bg-[#F2F2F7] border border-black/[0.06] pl-3.5 pr-10 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#008080]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Hiện hoặc ẩn mật khẩu"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] rounded-[10px] flex items-center justify-center text-[#6E6E73] hover:text-[#1C1C1E] transition-colors"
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
                aria-label="Áp dụng mật khẩu mã hóa"
                className="min-h-[42px] px-3.5 rounded-[12px] bg-[#1C1C1E] hover:bg-[#3A3A3C] text-white text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all active:scale-[0.97]"
              >
                <IconCheck className="w-3.5 h-3.5" />
                <span>Lưu</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 3. Lịch sử sao lưu (Database) */}
      <section className="rounded-[22px] bg-white border border-black/[0.06] overflow-hidden">
        <div className="px-4 py-3.5 sm:px-5 border-b border-black/[0.05] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <IconTile tone="brand" size="md" flat className="rounded-[11px]">
                <IconFileJson className="w-[17px] h-[17px]" />
              </IconTile>
              <div className="min-w-0">
                <h3 className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                  Lịch sử sao lưu
                </h3>
                <p className="text-[11px] text-[#6E6E73] tabular-nums truncate">
                  {records.length}/{backupSettings.retentionCount} bản ·{' '}
                  {formatBytes(databaseTotalBytes)}
                </p>
              </div>
            </div>

            {records.length > 1 && (
              <button
                type="button"
                onClick={handlePruneOldRecords}
                aria-label="Dọn bản sao lưu cũ"
                title="Dọn các bản sao lưu cũ"
                className="min-h-[36px] px-2.5 rounded-[10px] bg-[#F2F2F7] hover:bg-[#FF3B30]/10 hover:text-[#D70015] text-[#3A3A3C] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-[0.96]"
              >
                <IconDelete className="w-3.5 h-3.5" />
                <span>Dọn cũ</span>
              </button>
            )}
          </div>

          {/* Thanh tiến độ lưu giữ tối giản */}
          <div className="h-[3px] w-full rounded-full bg-[#F2F2F7] overflow-hidden">
            <div
              className="h-full bg-[#008080] rounded-full transition-all duration-300"
              style={{ width: `${retentionPct}%` }}
            />
          </div>

          {/* Bộ lọc + Tìm kiếm */}
          {records.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div
                role="tablist"
                aria-label="Lọc bản sao lưu"
                className="grid grid-cols-4 gap-1 p-1 rounded-[12px] bg-[#F2F2F7] shrink-0"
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
                    className={`min-h-[34px] px-1.5 sm:px-2.5 rounded-[9px] text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap truncate active:scale-[0.97] ${
                      historyFilter === tab.id
                        ? 'bg-white text-[#007070] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'text-[#6E6E73] hover:text-[#1C1C1E]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="hidden sm:inline opacity-65 tabular-nums">
                      {' '}
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="relative flex-1 min-w-0">
                <IconSearch className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Tìm ngày, tệp hoặc SHA-256..."
                  aria-label="Tìm kiếm bản sao lưu"
                  className="w-full min-h-[40px] rounded-[12px] bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#008080]/30 pl-8 pr-8 text-xs text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#008080]/40 transition-colors"
                />
                {historyQuery && (
                  <button
                    type="button"
                    onClick={() => setHistoryQuery('')}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#8E8E93] hover:text-[#1C1C1E]"
                  >
                    <IconClose className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Trạng thái trống / lọc rỗng / danh sách bản lưu */}
        {records.length === 0 ? (
          <div className="px-6 py-10 text-center space-y-3">
            <IconTile tone="neutral" size="xl" flat className="mx-auto w-12 h-12 rounded-[16px]">
              <IconFileJson className="w-6 h-6 text-[#8E8E93]" />
            </IconTile>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#1C1C1E]">
                Chưa có bản sao lưu
              </p>
              <p className="text-xs text-[#6E6E73] max-w-xs mx-auto leading-relaxed">
                Tạo bản đầu tiên để lưu toàn bộ hóa đơn, ảnh và mã kiểm tra toàn vẹn.
              </p>
            </div>
            <button
              type="button"
              onClick={handleManualBackupClick}
              disabled={isBackingUp}
              className="min-h-[44px] px-4 rounded-[12px] bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-[0.97]"
            >
              {isBackingUp ? (
                <IconLoading className="w-4 h-4 animate-spin" />
              ) : (
                <IconDownload className="w-4 h-4" />
              )}
              <span>Tạo bản đầu tiên</span>
            </button>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <p className="text-xs text-[#6E6E73]">
              Không có bản sao lưu phù hợp bộ lọc.
            </p>
            <button
              type="button"
              onClick={() => {
                setHistoryFilter('all');
                setHistoryQuery('');
              }}
              className="min-h-[40px] px-3.5 rounded-[12px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-xs font-semibold text-[#1C1C1E] transition-colors active:scale-[0.97]"
            >
              Xem tất cả ({records.length})
            </button>
          </div>
        ) : (
          <>
            <div className="divide-y divide-black/[0.05]">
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
                const shareState =
                  rowShareFeedback?.id === rec.id ? rowShareFeedback.state : null;
                const dlState =
                  rowDownloadFeedback?.id === rec.id
                    ? rowDownloadFeedback.state
                    : null;

                return (
                  <div
                    key={rec.id}
                    className={`px-4 py-3.5 sm:px-5 transition-colors ${
                      isLatest ? 'bg-[#008080]/[0.03]' : 'hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13.5px]">
                          <span className="font-semibold text-[#1C1C1E] tabular-nums">
                            {dateDisplay} · {timeDisplay}
                          </span>
                          {isLatest && (
                            <>
                              <span aria-hidden="true" className="text-[#C7C7CC]">
                                ·
                              </span>
                              <span className="text-[11px] font-semibold text-[#007070]">
                                Mới nhất
                              </span>
                            </>
                          )}
                          {rec.encrypted && (
                            <>
                              <span aria-hidden="true" className="text-[#C7C7CC]">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C26A00]">
                                <IconLock className="w-3 h-3" />
                                <span>AES-256</span>
                              </span>
                            </>
                          )}
                        </div>

                        <div className="text-[11px] font-mono text-[#6E6E73] truncate">
                          {rec.fileName}
                        </div>

                        <div className="text-[11px] text-[#6E6E73] tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>{formatTriggerLabel(rec.trigger)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.receiptCount} HĐ</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.imageCount} ảnh</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#1C1C1E]">
                            {formatBytes(rec.byteSize)}
                          </span>
                          {rec.writtenToDeviceFolder && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#007070]">Trên máy</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Thanh nút thao tác icon đồng đều */}
                      <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-black/[0.04]">
                        <button
                          type="button"
                          onClick={() => handleRestoreFromRecord(rec)}
                          aria-label="Khôi phục từ bản sao lưu này"
                          className="min-h-[42px] px-3 rounded-[11px] bg-[#008080]/10 hover:bg-[#008080]/15 text-[#007070] text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap active:scale-[0.96]"
                        >
                          <IconRestore className="w-3.5 h-3.5" />
                          <span>Khôi phục</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRowShare(rec)}
                            disabled={shareState === 'loading'}
                            aria-label="Chia sẻ bản sao lưu sang Drive hoặc Zalo"
                            title="Chia sẻ Drive / Zalo"
                            className={`min-h-[42px] min-w-[42px] rounded-[11px] flex items-center justify-center transition-all active:scale-[0.94] disabled:opacity-60 ${
                              shareState === 'success'
                                ? 'bg-[#34C759]/12 text-[#1E8E3E]'
                                : shareState === 'error'
                                  ? 'bg-[#FF3B30]/12 text-[#D70015]'
                                  : 'bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#3A3A3C]'
                            }`}
                          >
                            {shareState === 'loading' ? (
                              <IconLoading className="w-4 h-4 animate-spin" />
                            ) : shareState === 'success' ? (
                              <IconCheck className="w-4 h-4" />
                            ) : shareState === 'error' ? (
                              <IconError className="w-4 h-4" />
                            ) : (
                              <IconShare className="w-4 h-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              downloadJsonText(rec.jsonText, rec.fileName, rec.id)
                            }
                            disabled={dlState === 'loading'}
                            aria-label="Tải về file JSON"
                            title="Tải file JSON"
                            className={`min-h-[42px] min-w-[42px] rounded-[11px] flex items-center justify-center transition-all active:scale-[0.94] disabled:opacity-60 ${
                              dlState === 'success'
                                ? 'bg-[#34C759]/12 text-[#1E8E3E]'
                                : dlState === 'error'
                                  ? 'bg-[#FF3B30]/12 text-[#D70015]'
                                  : 'bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#3A3A3C]'
                            }`}
                          >
                            {dlState === 'loading' ? (
                              <IconLoading className="w-4 h-4 animate-spin" />
                            ) : dlState === 'success' ? (
                              <IconCheck className="w-4 h-4" />
                            ) : dlState === 'error' ? (
                              <IconError className="w-4 h-4" />
                            ) : (
                              <IconDownload className="w-4 h-4" />
                            )}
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
                            title="Chi tiết SHA-256"
                            className={`min-h-[42px] min-w-[42px] rounded-[11px] flex items-center justify-center transition-all active:scale-[0.94] ${
                              isExpanded
                                ? 'bg-[#008080]/12 text-[#007070]'
                                : 'bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#6E6E73]'
                            }`}
                          >
                            <IconChevronDown
                              className={`w-4 h-4 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(rec)}
                            aria-label="Xóa bản sao lưu"
                            title="Xóa bản sao lưu"
                            className="min-h-[42px] min-w-[42px] rounded-[11px] bg-[#F2F2F7] hover:bg-[#FF3B30]/12 text-[#8E8E93] hover:text-[#D70015] flex items-center justify-center transition-all active:scale-[0.94]"
                          >
                            <IconDelete className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Ngăn chi tiết toàn vẹn SHA-256 phẳng */}
                    {isExpanded && (
                      <div className="mt-3 p-3 rounded-[14px] bg-[#F2F2F7] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="space-y-1 min-w-0">
                          <div className="text-[11px] text-[#6E6E73]">SHA-256</div>
                          <div className="flex items-center gap-2">
                            <code className="font-mono text-[10.5px] text-[#1C1C1E] break-all flex-1 min-w-0">
                              {rec.checksumSha256}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopyChecksum(rec)}
                              aria-label="Sao chép SHA-256"
                              title="Sao chép SHA-256"
                              className={`min-h-[34px] min-w-[34px] px-2 rounded-[9px] text-[11px] font-medium inline-flex items-center justify-center gap-1 shrink-0 transition-all active:scale-[0.95] ${
                                copiedChecksumId === rec.id
                                  ? 'bg-[#34C759]/15 text-[#1E8E3E]'
                                  : 'bg-white text-[#3A3A3C] hover:bg-[#E5E5EA]'
                              }`}
                            >
                              {copiedChecksumId === rec.id ? (
                                <IconCheck className="w-3.5 h-3.5" />
                              ) : (
                                <IconCopy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-2 tabular-nums">
                          <span className="text-[11px] text-[#6E6E73]">
                            Schema v2 ·{' '}
                            {rec.encrypted ? 'AES-256-GCM' : 'JSON gốc'}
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
                            className="min-h-[34px] px-3 rounded-[9px] bg-white hover:bg-[#E5E5EA] text-[11px] font-semibold text-[#007070] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-[0.96]"
                          >
                            <IconFileJson className="w-3.5 h-3.5" />
                            <span>Xem JSON</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {!historyQuery.trim() && filteredRecords.length > 5 && (
              <div className="p-3 bg-[#FAFAFC] border-t border-black/[0.05]">
                <button
                  type="button"
                  onClick={() => setShowAllRecords((v) => !v)}
                  className="w-full min-h-[42px] rounded-[12px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-xs font-semibold text-[#1C1C1E] transition-colors active:scale-[0.99]"
                >
                  {showAllRecords
                    ? 'Thu gọn (5 bản mới nhất)'
                    : `Xem thêm ${filteredRecords.length - 5} bản cũ hơn`}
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

      {/* Modal Sao lưu → Quản lý (Apple iOS 28 Flat Centered Popup) */}
      <AppPopup
        isOpen={showFolderModal}
        onClose={() => {
          setShowFolderModal(false);
          setPreviewImageRecord(null);
          setPendingImageDelete(null);
          setSelectedImagePaths([]);
          setFolderQuery('');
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
        title="Quản lý sao lưu"
        subtitle={`${backupSettings.folderLabel} · ${formatBytes(totalUsedBytes)}`}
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
                    notify.success('Đã sao chép Backup_Info.json vào bộ nhớ tạm.', {
                      title: 'Đã sao chép',
                      icon: <IconCopy className="w-5 h-5" />,
                      dedupeKey: 'copy-info-json',
                    });
                    window.setTimeout(() => setCopiedInfoJson(false), 1800);
                  } catch {
                    void notify.error('Không thể sao chép vào bộ nhớ tạm.', {
                      title: 'Sao chép thất bại',
                      dedupeKey: 'clipboard-err',
                    });
                  }
                }}
                className="min-h-[44px] rounded-[12px] border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[13px] font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap"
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
                className="min-h-[44px] rounded-[12px] bg-[#008080] hover:bg-[#006a6a] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <IconDownload className="w-4 h-4" />
                <span>Tải JSON</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {/* Apple iOS Flat Segmented Control */}
        <div className="px-3.5 sm:px-4 pt-2.5 pb-2.5 bg-white dark:bg-[#1C1C1E] border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 space-y-2">
          <div
            role="tablist"
            aria-label="Danh mục quản lý sao lưu"
            className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-[#F2F2F7] dark:bg-[#2C2C2E]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={folderTab === 'database'}
              onClick={() => setFolderTab('database')}
              title="Danh sách bản sao lưu dữ liệu"
              className={`min-h-[36px] min-w-0 px-2 rounded-[9px] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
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
              title="Danh sách ảnh hóa đơn sao lưu"
              className={`min-h-[36px] min-w-0 px-2 rounded-[9px] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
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
              title="Thông tin Backup_Info.json"
              className={`min-h-[36px] min-w-0 px-2 rounded-[9px] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                folderTab === 'info'
                  ? 'bg-white dark:bg-[#1C1C1E] text-[#007070] dark:text-[#5EEAD4]'
                  : 'text-[#6E6E73] dark:text-[#AEAEB2] hover:text-[#1C1C1E] dark:hover:text-white'
              }`}
            >
              <IconInfo className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Thông tin</span>
            </button>
          </div>

          {folderTab === 'database' && records.length > 0 && (
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums truncate">
                <span className="font-semibold text-[#1C1C1E] dark:text-white">
                  {records.length}
                </span>{' '}
                bản lưu
                <span aria-hidden="true" className="mx-1.5">·</span>
                {formatBytes(databaseTotalBytes)}
                {folderQuery.trim() && (
                  <>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span>Khớp {filteredFolderRecords.length}</span>
                  </>
                )}
              </div>

              {records.length > 1 && (
                <button
                  type="button"
                  onClick={handlePruneOldRecords}
                  title="Xóa các bản sao lưu cũ, giữ lại bản mới nhất"
                  aria-label="Dọn các bản sao lưu cũ"
                  className="min-h-[32px] px-2.5 rounded-[9px] bg-[#FF3B30]/[0.08] hover:bg-[#FF3B30]/[0.14] active:scale-[0.97] text-[11px] font-semibold text-[#D70015] dark:text-[#FF857D] inline-flex items-center gap-1 shrink-0 whitespace-nowrap transition-all"
                >
                  <IconDelete className="w-3.5 h-3.5" />
                  <span>Dọn cũ</span>
                </button>
              )}
            </div>
          )}

          {folderTab === 'database' && records.length > 3 && (
            <div className="relative">
              <IconSearch className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={folderQuery}
                onChange={(e) => setFolderQuery(e.target.value)}
                placeholder="Tìm theo tên, ngày tạo, mã hóa..."
                aria-label="Tìm kiếm bản sao lưu"
                className="w-full h-9 pl-8 pr-8 rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[12px] text-[#1C1C1E] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#008080]/25 transition-all"
              />
              {folderQuery && (
                <button
                  type="button"
                  onClick={() => setFolderQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  title="Xóa tìm kiếm"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#8E8E93] hover:text-[#1C1C1E] dark:hover:text-white absolute right-1 top-1/2 -translate-y-1/2 transition-colors"
                >
                  <IconClose className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Dedicated Internal Scrollable Flat Canvas */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#F2F2F7] dark:bg-[#000000] p-3 sm:p-4 space-y-2.5">

          {folderTab === 'database' &&
            (records.length === 0 ? (
              <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] py-10 px-6 text-center space-y-2">
                <IconTile
                  tone="neutral"
                  size="xl"
                  flat
                  className="mx-auto w-11 h-11 rounded-[14px]"
                >
                  <IconFileJson className="w-5 h-5" />
                </IconTile>
                <div className="text-[13px] font-semibold text-[#1C1C1E] dark:text-white">
                  Chưa có bản sao lưu
                </div>
                <div className="text-[12px] text-[#6E6E73] dark:text-[#AEAEB2]">
                  Tạo bản sao lưu đầu tiên để quản lý tại đây.
                </div>
              </div>
            ) : filteredFolderRecords.length === 0 ? (
              <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] py-9 px-6 text-center space-y-2">
                <IconSearch className="w-5 h-5 mx-auto text-[#8E8E93]" />
                <div className="text-[13px] font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
                  Không tìm thấy bản sao lưu phù hợp.
                </div>
                <button
                  type="button"
                  onClick={() => setFolderQuery('')}
                  className="min-h-[36px] px-3.5 rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[12px] font-semibold text-[#007070] dark:text-[#5EEAD4] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors"
                >
                  Hiện tất cả
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredFolderRecords.map((rec) => {
                  const isNewest = records[0]?.id === rec.id;
                  const createdDate = new Date(rec.createdAt);
                  const createdText = createdDate.toLocaleString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const shareState =
                    rowShareFeedback?.id === rec.id
                      ? rowShareFeedback.state
                      : 'idle';
                  const downloadState =
                    rowDownloadFeedback?.id === rec.id
                      ? rowDownloadFeedback.state
                      : 'idle';

                  return (
                    <div
                      key={rec.id}
                      className="rounded-[16px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-3 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        {/* Left Info Block */}
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <IconTile
                            tone={rec.encrypted ? 'amber' : 'brand'}
                            size="md"
                            flat
                            className="rounded-[10px] mt-0.5"
                          >
                            {rec.encrypted ? (
                              <IconLock className="w-4 h-4" />
                            ) : (
                              <IconFileJson className="w-4 h-4" />
                            )}
                          </IconTile>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div
                              title={rec.fileName}
                              className="text-[13px] font-semibold text-[#1C1C1E] dark:text-white font-mono truncate leading-snug"
                            >
                              {rec.fileName}
                            </div>

                            <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>{createdText}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatBytes(rec.byteSize)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{rec.receiptCount} hóa đơn</span>
                            </div>

                            <div className="text-[11px] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pt-0.5">
                              {isNewest && (
                                <>
                                  <span className="font-semibold text-[#007070] dark:text-[#5EEAD4]">
                                    Mới nhất
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-[#C7C7CC] dark:text-[#48484A]"
                                  >
                                    ·
                                  </span>
                                </>
                              )}
                              <span className="text-[#6E6E73] dark:text-[#AEAEB2]">
                                {rec.trigger === 'manual' ? 'Thủ công' : 'Tự động'}
                              </span>
                              {rec.encrypted && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-[#C7C7CC] dark:text-[#48484A]"
                                  >
                                    ·
                                  </span>
                                  <span className="font-medium text-[#C26A00] dark:text-[#FFC062]">
                                    AES-256
                                  </span>
                                </>
                              )}
                              {rec.writtenToDeviceFolder && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-[#C7C7CC] dark:text-[#48484A]"
                                  >
                                    ·
                                  </span>
                                  <span className="text-[#1E8E3E] dark:text-[#6EE792] font-medium">
                                    Trên máy
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Uniform Compact Icon Action Row */}
                        <div className="grid grid-cols-5 sm:flex sm:items-center gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-black/[0.05] dark:border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => handleRestoreFromRecord(rec)}
                            aria-label={`Khôi phục ${rec.fileName}`}
                            title="Khôi phục bản sao lưu này"
                            className="h-10 sm:w-10 rounded-[10px] bg-[#008080]/10 hover:bg-[#008080]/18 active:scale-[0.94] text-[#007070] dark:text-[#5EEAD4] flex items-center justify-center transition-all"
                          >
                            <IconRestore className="w-[17px] h-[17px]" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setCopiedJsonModal(false);
                              setJsonModalRecord({
                                fileName: rec.fileName,
                                jsonText: rec.jsonText,
                              });
                            }}
                            aria-label={`Xem nội dung JSON ${rec.fileName}`}
                            title="Xem nội dung JSON"
                            className="h-10 sm:w-10 rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-[0.94] text-[#3A3A3C] dark:text-[#D1D1D6] flex items-center justify-center transition-all"
                          >
                            <IconEye className="w-[17px] h-[17px]" />
                          </button>

                          <button
                            type="button"
                            disabled={shareState === 'loading'}
                            onClick={() => handleRowShare(rec)}
                            aria-label={`Chia sẻ ${rec.fileName}`}
                            title={
                              shareState === 'success'
                                ? 'Đã mở trình chia sẻ'
                                : shareState === 'error'
                                  ? 'Chia sẻ thất bại'
                                  : 'Chia sẻ qua Drive / Zalo'
                            }
                            className={`h-10 sm:w-10 rounded-[10px] active:scale-[0.94] flex items-center justify-center transition-all ${
                              shareState === 'success'
                                ? 'bg-[#34C759]/14 text-[#1E8E3E] dark:text-[#6EE792]'
                                : shareState === 'error'
                                  ? 'bg-[#FF3B30]/14 text-[#D70015] dark:text-[#FF857D]'
                                  : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[#3A3A3C] dark:text-[#D1D1D6]'
                            }`}
                          >
                            {shareState === 'loading' ? (
                              <IconLoading className="w-[17px] h-[17px] animate-spin" />
                            ) : shareState === 'success' ? (
                              <IconCheck className="w-[17px] h-[17px]" />
                            ) : shareState === 'error' ? (
                              <IconError className="w-[17px] h-[17px]" />
                            ) : (
                              <IconShare className="w-[17px] h-[17px]" />
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={downloadState === 'loading'}
                            onClick={() =>
                              downloadJsonText(rec.jsonText, rec.fileName, rec.id)
                            }
                            aria-label={`Tải xuống ${rec.fileName}`}
                            title={
                              downloadState === 'success'
                                ? 'Đã tải tệp về máy'
                                : downloadState === 'error'
                                  ? 'Tải xuống thất bại'
                                  : 'Tải tệp JSON về máy'
                            }
                            className={`h-10 sm:w-10 rounded-[10px] active:scale-[0.94] flex items-center justify-center transition-all ${
                              downloadState === 'success'
                                ? 'bg-[#34C759]/14 text-[#1E8E3E] dark:text-[#6EE792]'
                                : downloadState === 'error'
                                  ? 'bg-[#FF3B30]/14 text-[#D70015] dark:text-[#FF857D]'
                                  : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[#3A3A3C] dark:text-[#D1D1D6]'
                            }`}
                          >
                            {downloadState === 'loading' ? (
                              <IconLoading className="w-[17px] h-[17px] animate-spin" />
                            ) : downloadState === 'success' ? (
                              <IconCheck className="w-[17px] h-[17px]" />
                            ) : downloadState === 'error' ? (
                              <IconError className="w-[17px] h-[17px]" />
                            ) : (
                              <IconDownload className="w-[17px] h-[17px]" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(rec)}
                            aria-label={`Xóa bản sao lưu ${rec.fileName}`}
                            title="Xóa bản sao lưu này (có xác nhận)"
                            className="h-10 sm:w-10 rounded-[10px] bg-[#FF3B30]/[0.09] hover:bg-[#FF3B30]/[0.16] active:scale-[0.94] text-[#D70015] dark:text-[#FF857D] flex items-center justify-center transition-all"
                          >
                            <IconDelete className="w-[17px] h-[17px]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

          {folderTab === 'images' && (
            <div className="space-y-2.5">
              {permState && permState.folderLinkStatus !== 'linked' && (
                <div className="rounded-[14px] border border-[#FF9500]/25 bg-[#FF9500]/10 px-3 py-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    <IconWarning className="w-4 h-4 text-[#C26A00] dark:text-[#FFC062] mt-0.5 shrink-0" />
                    <p className="text-[11px] text-[#8F4F00] dark:text-[#FFD699] leading-snug">
                      {permState.folderLinkStatus === 'permission_lost'
                        ? 'Mất quyền thư mục hệ thống — cấp lại quyền để đồng bộ xóa ảnh trên máy.'
                        : 'Chưa liên kết thư mục hệ thống để đồng bộ xóa ảnh trên bộ nhớ ngoài.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestReadWritePermission}
                    className="min-h-[36px] px-3 rounded-[10px] bg-white dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.12] text-[11px] font-semibold text-[#1C1C1E] dark:text-white active:scale-[0.96] shrink-0 whitespace-nowrap transition-all"
                  >
                    {permState.folderLinkStatus === 'permission_lost'
                      ? 'Cấp lại quyền'
                      : 'Cấp quyền'}
                  </button>
                </div>
              )}

              {images.length === 0 ? (
                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] py-10 px-6 text-center space-y-2">
                  <IconTile
                    tone="neutral"
                    size="xl"
                    flat
                    className="mx-auto w-11 h-11 rounded-[14px]"
                  >
                    <IconFileImage className="w-5 h-5" />
                  </IconTile>
                  <div className="text-[13px] font-semibold text-[#1C1C1E] dark:text-white">
                    Chưa có ảnh hóa đơn
                  </div>
                  <div className="text-[12px] text-[#6E6E73] dark:text-[#AEAEB2]">
                    Ảnh hóa đơn sao lưu sẽ hiển thị tại đây.
                  </div>
                </div>
              ) : (
                <>
                  {/* Flat Selection Action Toolbar */}
                  <div className="rounded-[14px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] px-2.5 py-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleToggleSelectAllImages}
                      title={allImagesSelected ? 'Bỏ chọn tất cả ảnh' : 'Chọn tất cả ảnh'}
                      className="min-h-[38px] px-2 rounded-[10px] hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E] flex items-center gap-2 text-[12px] font-semibold text-[#1C1C1E] dark:text-white transition-colors min-w-0"
                    >
                      {allImagesSelected ? (
                        <IconCheckSquare className="w-4 h-4 text-[#FF3B30] shrink-0" />
                      ) : (
                        <IconSquare className="w-4 h-4 text-[#8E8E93] shrink-0" />
                      )}
                      <span className="truncate">
                        {allImagesSelected ? 'Bỏ chọn' : 'Chọn tất cả'}
                      </span>
                      <span className="text-[11px] font-normal text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums shrink-0">
                        {selectedImages.length}/{images.length}
                        {selectedImages.length > 0
                          ? ` · ${formatBytes(selectedImagesBytes)}`
                          : ''}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={selectedImages.length === 0 || isDeletingImages}
                      onClick={() => setPendingImageDelete(selectedImages)}
                      title="Xóa các ảnh đã chọn (có xác nhận)"
                      aria-label="Xóa các ảnh đã chọn"
                      className="min-h-[38px] px-3 rounded-[10px] bg-[#FF3B30] hover:bg-[#D70015] disabled:bg-[#F2F2F7] dark:disabled:bg-[#2C2C2E] disabled:text-[#8E8E93] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 active:scale-[0.97] transition-all shrink-0 whitespace-nowrap"
                    >
                      <IconDelete className="w-3.5 h-3.5" />
                      <span className="tabular-nums">
                        {selectedImages.length > 0
                          ? `Xóa (${selectedImages.length})`
                          : 'Xóa'}
                      </span>
                    </button>
                  </div>

                  {/* Flat Grouped Image List */}
                  <div className="rounded-[16px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                    {images.map((img) => {
                      const isSelected = selectedImagePathSet.has(img.path);
                      const displayName = img.path.replace(/^Images\//, '');
                      return (
                        <div
                          key={img.path}
                          className={`px-2 py-2 sm:px-3 flex items-center justify-between gap-2 transition-colors ${
                            isSelected ? 'bg-[#FF3B30]/[0.05]' : ''
                          }`}
                        >
                          <div className="flex items-center gap-1 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => handleToggleSelectImage(img.path)}
                              aria-label={`Chọn ${img.path}`}
                              aria-pressed={isSelected}
                              title={isSelected ? 'Bỏ chọn ảnh' : 'Chọn ảnh'}
                              className="w-10 h-10 rounded-[10px] flex items-center justify-center hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E] shrink-0 transition-colors"
                            >
                              {isSelected ? (
                                <IconCheckSquare className="w-[18px] h-[18px] text-[#FF3B30]" />
                              ) : (
                                <IconSquare className="w-[18px] h-[18px] text-[#8E8E93]" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setPreviewImageRecord(img)}
                              title={`Xem ảnh ${displayName}`}
                              className="min-w-0 flex-1 min-h-[40px] px-1.5 rounded-[10px] hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E] flex items-center gap-2.5 text-left transition-colors"
                            >
                              <IconTile
                                tone="brand"
                                size="sm"
                                flat
                                className="rounded-[9px]"
                              >
                                <IconFileImage className="w-3.5 h-3.5" />
                              </IconTile>
                              <div className="min-w-0 flex-1">
                                <div className="text-[12px] font-semibold text-[#1C1C1E] dark:text-white font-mono truncate">
                                  {displayName}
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
                              className="w-10 h-10 rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-[0.94] text-[#3A3A3C] dark:text-[#D1D1D6] flex items-center justify-center transition-all shrink-0"
                            >
                              <IconEye className="w-[17px] h-[17px]" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setPendingImageDelete([img])}
                              title="Xóa ảnh này (có xác nhận)"
                              aria-label={`Xóa ${img.path}`}
                              className="w-10 h-10 rounded-[10px] bg-[#FF3B30]/[0.09] hover:bg-[#FF3B30]/[0.16] active:scale-[0.94] text-[#D70015] dark:text-[#FF857D] flex items-center justify-center transition-all shrink-0"
                            >
                              <IconDelete className="w-[17px] h-[17px]" />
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
            <div className="space-y-2.5">
              {/* Apple iOS Key-Value Summary Table */}
              <div className="rounded-[16px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[12px] text-[#6E6E73] dark:text-[#AEAEB2]">
                    Thư mục lưu trữ
                  </span>
                  <span className="text-[12px] font-semibold text-[#1C1C1E] dark:text-white font-mono truncate">
                    {backupSettings.folderLabel}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[12px] text-[#6E6E73] dark:text-[#AEAEB2]">
                    Bản sao lưu JSON
                  </span>
                  <span className="text-[12px] font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    {records.length} tệp · {formatBytes(databaseTotalBytes)}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[12px] text-[#6E6E73] dark:text-[#AEAEB2]">
                    Ảnh hóa đơn
                  </span>
                  <span className="text-[12px] font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    {images.length} ảnh · {formatBytes(totalUsedBytes - databaseTotalBytes)}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[12px] text-[#6E6E73] dark:text-[#AEAEB2]">
                    Tổng dung lượng
                  </span>
                  <span className="text-[12px] font-semibold text-[#007070] dark:text-[#5EEAD4] tabular-nums">
                    {formatBytes(totalUsedBytes)}
                  </span>
                </div>
              </div>

              {/* Raw Metadata JSON */}
              <pre className="rounded-[16px] bg-[#1C1C1E] dark:bg-[#141416] border border-black/[0.08] dark:border-white/[0.1] text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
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
        surface="glass"
        icon={<IconDelete className="w-7 h-7" />}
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
        showBackButton
        backLabel="Quay lại"
        hideCloseButton
        title={
          jsonModalRecord ? (
            <span className="font-mono text-[13px] sm:text-sm">
              {jsonModalRecord.fileName}
            </span>
          ) : (
            'Nội dung JSON'
          )
        }
        subtitle="Xem nội dung, sao chép hoặc lưu về máy"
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
                    notify.success('Đã sao chép nội dung JSON sao lưu.', {
                      title: 'Đã sao chép JSON',
                      icon: <IconCopy className="w-5 h-5" />,
                      dedupeKey: 'copy-raw-json',
                    });
                    window.setTimeout(() => setCopiedJsonModal(false), 1800);
                  } catch {
                    void notify.error('Không thể sao chép nội dung JSON.', {
                      title: 'Sao chép thất bại',
                      dedupeKey: 'clipboard-err',
                    });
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

      {/* Unified Glass iOS Confirmation Popup for Restore / Delete / Migrate */}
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
        surface="glass"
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
