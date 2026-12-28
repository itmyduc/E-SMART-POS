import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconCheck,
  IconCloudCheck,
  IconCloudOff,
  IconDelete,
  IconDownload,
  IconError,
  IconGoogleDrive,
  IconLoading,
  IconLock,
  IconRefresh,
  IconRestore,
  IconUpload,
  IconWarning,
} from './AppIcons';
import { useAppNotify } from './ui/AppNotificationProvider';
import {
  BackupRecord,
  BackupSettings,
  downloadBackupJsonToDevice,
  formatBytes,
  getSessionBackupPassword,
  listBackupRecords,
  listStoredImages,
} from '../utils/backupManager';
import {
  DriveReauthRequiredError,
  GoogleDriveAuthSnapshot,
  clearCachedAccessToken,
  connectGoogleDriveAccount,
  disconnectGoogleDriveAccount,
  ensureDriveAccessToken,
  getGoogleDriveAuthSnapshot,
  getInMemoryDriveAccessToken,
  subscribeGoogleDriveAuth,
} from '../utils/googleDriveAuth';
import {
  DriveApiError,
  DriveBackupFileItem,
  DriveUploadProgressInfo,
  deleteDriveBackupFile,
  downloadDriveBackupContent,
  listDriveBackupFiles,
  uploadBackupToDrive,
} from '../utils/googleDriveBackup';

interface GoogleDriveBackupSectionProps {
  backupSettings: BackupSettings;
  isBackingUp: boolean;
  backupVersionTick: number;
  onUpdateBackupSettings: (next: BackupSettings) => void;
  onRunManualBackup: () => Promise<BackupRecord | null>;
  onRestoreFromDriveJson: (params: {
    rawText: string;
    fileName: string;
    driveFolderId: string | null;
  }) => Promise<void>;
}

export const GoogleDriveBackupSection: React.FC<GoogleDriveBackupSectionProps> = ({
  backupSettings,
  isBackingUp,
  backupVersionTick,
  onUpdateBackupSettings,
  onRunManualBackup,
  onRestoreFromDriveJson,
}) => {
  const notify = useAppNotify();
  const [authSnap, setAuthSnap] = useState<GoogleDriveAuthSnapshot>(() =>
    getGoogleDriveAuthSnapshot()
  );
  const [driveFiles, setDriveFiles] = useState<DriveBackupFileItem[]>([]);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);
  const [uploadProgress, setUploadProgress] =
    useState<DriveUploadProgressInfo | null>(null);
  const [activeFileOp, setActiveFileOp] = useState<{
    fileId: string;
    action: 'download' | 'restore' | 'delete';
    percent?: number;
  } | null>(null);
  const [driveError, setDriveError] = useState<string | null>(
    backupSettings.lastDriveError || null
  );

  const settingsRef = useRef(backupSettings);
  settingsRef.current = backupSettings;

  useEffect(() => {
    const unsubscribe = subscribeGoogleDriveAuth((nextSnap) => {
      setAuthSnap(nextSnap);
      if (nextSnap.account?.email) {
        const cur = settingsRef.current;
        if (
          cur.driveAccountEmail !== nextSnap.account.email ||
          cur.driveAccountName !== nextSnap.account.displayName
        ) {
          onUpdateBackupSettings({
            ...cur,
            driveAccountEmail: nextSnap.account.email,
            driveAccountName: nextSnap.account.displayName,
          });
        }
      }
    });
    return unsubscribe;
  }, [onUpdateBackupSettings]);

  const effectiveEmail =
    authSnap.account?.email || backupSettings.driveAccountEmail || null;

  const isTokenActive =
    authSnap.connectionState === 'connected' &&
    Boolean(getInMemoryDriveAccessToken());

  const isNeedsReauth =
    !isTokenActive &&
    (authSnap.connectionState === 'needs_reauth' ||
      Boolean(backupSettings.driveAccountEmail));

  const fetchDriveFileList = useCallback(
    async (opts?: { createFolderIfMissing?: boolean; silent?: boolean }) => {
      const token = getInMemoryDriveAccessToken();
      if (!token) return;

      setIsLoadingFiles(true);
      try {
        const res = await listDriveBackupFiles(
          token,
          settingsRef.current.driveFolderId,
          { createFolderIfMissing: opts?.createFolderIfMissing }
        );
        setDriveFiles(res.files);
        setDriveError(null);
        if (res.folderId && res.folderId !== settingsRef.current.driveFolderId) {
          onUpdateBackupSettings({
            ...settingsRef.current,
            driveFolderId: res.folderId,
          });
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách sao lưu từ Google Drive.';
        setDriveError(msg);
        if (
          err instanceof DriveApiError &&
          err.errorCode === 'UNAUTHORIZED'
        ) {
          onUpdateBackupSettings({
            ...settingsRef.current,
            lastDriveStatus: 'needs_reauth',
            lastDriveError: msg,
          });
        } else if (!opts?.silent) {
          void notify.error(msg, {
            title: 'Lỗi tải Google Drive',
            dedupeKey: 'drive-list-err',
          });
        }
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [notify, onUpdateBackupSettings]
  );

  // Refresh cloud files automatically when connected or when auto-sync completes
  useEffect(() => {
    if (isTokenActive) {
      void fetchDriveFileList({ createFolderIfMissing: false, silent: true });
    } else if (!effectiveEmail) {
      setDriveFiles([]);
    }
  }, [isTokenActive, effectiveEmail, backupVersionTick, fetchDriveFileList]);

  useEffect(() => {
    if (backupSettings.lastDriveError) {
      setDriveError(backupSettings.lastDriveError);
    }
  }, [backupSettings.lastDriveError]);

  const handleConnectGoogleDrive = async () => {
    if (isConnecting) return;
    setIsConnecting(true);
    setDriveError(null);

    try {
      const res = await connectGoogleDriveAccount({
        loginHintEmail: effectiveEmail,
      });
      if (res.cancelled || !res.accessToken) {
        return;
      }

      const listRes = await listDriveBackupFiles(
        res.accessToken,
        settingsRef.current.driveFolderId,
        { createFolderIfMissing: true }
      );
      setDriveFiles(listRes.files);

      onUpdateBackupSettings({
        ...settingsRef.current,
        driveAccountEmail: res.account?.email || settingsRef.current.driveAccountEmail,
        driveAccountName: res.account?.displayName || settingsRef.current.driveAccountName,
        driveFolderId: listRes.folderId || settingsRef.current.driveFolderId,
        lastDriveStatus: 'idle',
        lastDriveError: null,
      });

      notify.success(
        `Đã kết nối Google Drive (${res.account?.email || 'Tài khoản Google'}) và sẵn sàng thư mục "E-SMART POS".`,
        {
          title: 'Đã kết nối Google Drive',
          icon: <IconCloudCheck className="w-5 h-5" />,
          iconTone: 'emerald',
          dedupeKey: 'drive-connect-ok',
        }
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể kết nối Google Drive. Vui lòng thử lại.';
      setDriveError(msg);
      void notify.error(msg, {
        title: 'Kết nối Google Drive thất bại',
        dedupeKey: 'drive-connect-err',
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnectGoogleDrive = async () => {
    const confirmed = await notify.confirm({
      title: 'Ngắt kết nối Google Drive?',
      message: effectiveEmail
        ? `Ngắt liên kết tài khoản ${effectiveEmail} và tắt sao lưu đám mây tự động trên thiết bị này.`
        : 'Ngắt liên kết tài khoản Google Drive khỏi ứng dụng.',
      note: 'Các tệp sao lưu đã lưu trong thư mục E-SMART POS trên Google Drive của bạn vẫn được giữ nguyên.',
      confirmLabel: 'Ngắt kết nối',
      cancelLabel: 'Hủy',
      tone: 'amber',
      icon: <IconCloudOff className="w-7 h-7" />,
    });
    if (!confirmed) return;

    await disconnectGoogleDriveAccount();
    setDriveFiles([]);
    setDriveError(null);
    onUpdateBackupSettings({
      ...settingsRef.current,
      googleDriveAutoBackup: false,
      driveAccountEmail: null,
      driveAccountName: null,
      driveFolderId: null,
      lastDriveStatus: 'idle',
      lastDriveError: null,
    });
    notify.info('Đã ngắt kết nối tài khoản Google Drive khỏi E-SMART POS.', {
      title: 'Đã ngắt Google Drive',
      icon: <IconCloudOff className="w-5 h-5" />,
      dedupeKey: 'drive-disconnect-ok',
    });
  };

  const handleBackupNowToDrive = async () => {
    if (isUploadingDrive || isBackingUp) return;

    if (backupSettings.passwordProtected && !getSessionBackupPassword()) {
      void notify.warning(
        'Bạn đang bật mã hóa AES-256. Vui lòng nhập mật khẩu mã hóa trước khi sao lưu lên Google Drive.',
        {
          title: 'Thiếu mật khẩu mã hóa',
          singleButton: true,
          acknowledgeLabel: 'Đã hiểu',
          dedupeKey: 'drive-need-pw',
        }
      );
      return;
    }

    setIsUploadingDrive(true);
    setDriveError(null);
    setUploadProgress({
      percent: 2,
      stageLabel: 'Đang chuẩn bị dữ liệu sao lưu mới nhất...',
    });

    onUpdateBackupSettings({
      ...settingsRef.current,
      lastDriveStatus: 'running',
      lastDriveError: null,
    });

    try {
      const { token, account } = await ensureDriveAccessToken({
        interactiveIfNeeded: true,
        loginHintEmail: effectiveEmail,
      });

      // Create a fresh local snapshot (or use local runManualBackup so Drive always uploads up-to-date data)
      const created = await onRunManualBackup();
      const allRecords = created ? [created] : await listBackupRecords();
      const latestRecord = allRecords[0];
      if (!latestRecord) {
        throw new Error('Không thể tạo bản sao lưu để tải lên Google Drive.');
      }

      const storedImages = await listStoredImages();
      const result = await uploadBackupToDrive({
        token,
        record: latestRecord,
        images: storedImages,
        knownFolderId: settingsRef.current.driveFolderId,
        retentionCount: settingsRef.current.retentionCount,
        onProgress: (info) => setUploadProgress(info),
      });

      const syncedAt =
        result.uploadedFile.createdTime || new Date().toISOString();
      onUpdateBackupSettings({
        ...settingsRef.current,
        driveAccountEmail: account?.email || settingsRef.current.driveAccountEmail,
        driveAccountName:
          account?.displayName || settingsRef.current.driveAccountName,
        driveFolderId: result.folderId,
        lastDriveBackupAt: syncedAt,
        lastDriveBackupFileName: result.uploadedFile.name,
        lastDriveStatus: 'success',
        lastDriveError: null,
      });

      await fetchDriveFileList({ createFolderIfMissing: false, silent: true });

      notify.success(
        `Đã sao lưu "${result.uploadedFile.name}" (${latestRecord.receiptCount} biên lai${
          result.syncedImagesCount > 0
            ? `, đồng bộ thêm ${result.syncedImagesCount} ảnh`
            : ''
        }) vào thư mục E-SMART POS trên Google Drive.`,
        {
          title: 'Sao lưu Google Drive thành công',
          icon: <IconCloudCheck className="w-5 h-5" />,
          iconTone: 'emerald',
          dedupeKey: 'drive-upload-ok',
        }
      );
    } catch (err) {
      const isUnauthorized =
        err instanceof DriveApiError && err.errorCode === 'UNAUTHORIZED';
      const isReauth =
        isUnauthorized || err instanceof DriveReauthRequiredError;
      if (isUnauthorized) {
        clearCachedAccessToken();
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể sao lưu lên Google Drive.';
      setDriveError(msg);
      onUpdateBackupSettings({
        ...settingsRef.current,
        lastDriveStatus: isReauth ? 'needs_reauth' : 'error',
        lastDriveError: msg,
      });
      void notify.error(msg, {
        title: 'Sao lưu Google Drive thất bại',
        dedupeKey: 'drive-upload-err',
      });
    } finally {
      setIsUploadingDrive(false);
      window.setTimeout(() => setUploadProgress(null), 900);
    }
  };

  const handleToggleDriveAutoBackup = async () => {
    const nextEnabled = !backupSettings.googleDriveAutoBackup;
    if (nextEnabled && !isTokenActive) {
      await handleConnectGoogleDrive();
      if (!getInMemoryDriveAccessToken()) {
        return;
      }
    }

    onUpdateBackupSettings({
      ...settingsRef.current,
      googleDriveAutoBackup: nextEnabled,
      lastDriveError: nextEnabled ? settingsRef.current.lastDriveError : null,
    });

    notify.success(
      nextEnabled
        ? `Đã bật tự động đồng bộ lên Google Drive theo chu kỳ ${backupSettings.intervalDays} ngày.`
        : 'Đã tắt tự động sao lưu lên Google Drive.',
      {
        title: nextEnabled ? 'Đã bật đồng bộ Drive' : 'Đã tắt đồng bộ Drive',
        icon: nextEnabled ? (
          <IconCloudCheck className="w-5 h-5" />
        ) : (
          <IconCloudOff className="w-5 h-5" />
        ),
        iconTone: nextEnabled ? 'emerald' : 'neutral',
        dedupeKey: 'drive-auto-toggle',
      }
    );
  };

  const handleDownloadDriveFile = async (file: DriveBackupFileItem) => {
    if (activeFileOp) return;
    setActiveFileOp({ fileId: file.id, action: 'download', percent: 5 });
    try {
      const { token } = await ensureDriveAccessToken({
        interactiveIfNeeded: true,
        loginHintEmail: effectiveEmail,
      });
      const rawText = await downloadDriveBackupContent(
        token,
        file.id,
        (pct) => {
          setActiveFileOp({
            fileId: file.id,
            action: 'download',
            percent: pct,
          });
        }
      );
      const res = await downloadBackupJsonToDevice(rawText, file.name);
      if (!res.cancelled) {
        notify.success(res.message, {
          title: 'Đã tải bản sao lưu Drive',
          icon: <IconDownload className="w-5 h-5" />,
          dedupeKey: `drive-dl-${file.id}`,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Không thể tải "${file.name}" từ Google Drive.`;
      setDriveError(msg);
      void notify.error(msg, {
        title: 'Tải từ Google Drive thất bại',
        dedupeKey: 'drive-dl-err',
      });
    } finally {
      setActiveFileOp(null);
    }
  };

  const handleRestoreDriveFile = async (file: DriveBackupFileItem) => {
    if (activeFileOp) return;
    setActiveFileOp({ fileId: file.id, action: 'restore', percent: 5 });
    try {
      const { token } = await ensureDriveAccessToken({
        interactiveIfNeeded: true,
        loginHintEmail: effectiveEmail,
      });
      const rawText = await downloadDriveBackupContent(
        token,
        file.id,
        (pct) => {
          setActiveFileOp({
            fileId: file.id,
            action: 'restore',
            percent: pct,
          });
        }
      );
      await onRestoreFromDriveJson({
        rawText,
        fileName: file.name,
        driveFolderId:
          file.parentFolderId || settingsRef.current.driveFolderId || null,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Không thể khôi phục từ "${file.name}" trên Google Drive.`;
      setDriveError(msg);
      void notify.error(msg, {
        title: 'Khôi phục từ Google Drive thất bại',
        dedupeKey: 'drive-restore-err',
      });
    } finally {
      setActiveFileOp(null);
    }
  };

  const handleDeleteDriveFile = async (file: DriveBackupFileItem) => {
    if (activeFileOp) return;
    const confirmed = await notify.confirm({
      title: 'Xóa bản sao lưu trên Drive?',
      message: (
        <>
          Xóa tệp{' '}
          <span className="font-mono font-semibold text-[#1C1C1E] dark:text-white">
            {file.name}
          </span>{' '}
          khỏi Google Drive?
        </>
      ),
      note: 'Tệp trên đám mây sẽ bị xóa vĩnh viễn. Dữ liệu hóa đơn hiện có trên máy không bị ảnh hưởng.',
      confirmLabel: 'Xóa trên Drive',
      cancelLabel: 'Hủy',
      tone: 'danger',
      icon: <IconDelete className="w-7 h-7" />,
    });
    if (!confirmed) return;

    setActiveFileOp({ fileId: file.id, action: 'delete' });
    try {
      const { token } = await ensureDriveAccessToken({
        interactiveIfNeeded: true,
        loginHintEmail: effectiveEmail,
      });
      await deleteDriveBackupFile(token, file.id);
      setDriveFiles((prev) => prev.filter((item) => item.id !== file.id));
      notify.success(`Đã xóa "${file.name}" khỏi thư mục E-SMART POS trên Google Drive.`, {
        title: 'Đã xóa bản sao lưu đám mây',
        icon: <IconDelete className="w-5 h-5" />,
        dedupeKey: `drive-del-${file.id}`,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Không thể xóa "${file.name}" trên Google Drive.`;
      setDriveError(msg);
      void notify.error(msg, {
        title: 'Xóa trên Drive thất bại',
        dedupeKey: 'drive-del-err',
      });
    } finally {
      setActiveFileOp(null);
    }
  };

  const totalCloudBytes = useMemo(
    () => driveFiles.reduce((sum, item) => sum + (item.size || 0), 0),
    [driveFiles]
  );

  // Determine clear live connection status pill
  let statusText = 'Chưa kết nối';
  let statusColorClass = 'text-[#6E6E73]';
  let dotColorClass = 'bg-[#8E8E93]';

  if (isUploadingDrive || backupSettings.lastDriveStatus === 'running') {
    statusText = 'Đang sao lưu...';
    statusColorClass = 'text-[#007070]';
    dotColorClass = 'bg-[#008080] animate-pulse';
  } else if (isConnecting) {
    statusText = 'Đang xác thực...';
    statusColorClass = 'text-[#007070]';
    dotColorClass = 'bg-[#008080] animate-pulse';
  } else if (isTokenActive) {
    if (backupSettings.lastDriveStatus === 'error' && driveError) {
      statusText = 'Lỗi đồng bộ';
      statusColorClass = 'text-[#D70015]';
      dotColorClass = 'bg-[#FF3B30]';
    } else if (backupSettings.lastDriveStatus === 'success') {
      statusText = 'Sao lưu thành công';
      statusColorClass = 'text-[#1E8E3E]';
      dotColorClass = 'bg-[#34C759]';
    } else {
      statusText = 'Đã kết nối';
      statusColorClass = 'text-[#1E8E3E]';
      dotColorClass = 'bg-[#34C759]';
    }
  } else if (isNeedsReauth) {
    statusText = 'Cần xác thực lại';
    statusColorClass = 'text-[#C26A00]';
    dotColorClass = 'bg-[#FF9500]';
  }

  return (
    <section
      aria-label="Google Drive"
      data-testid="google-drive-backup-section"
      className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden"
    >
      {/* Header row with official Google Drive logo & live connection badge */}
      <div className="px-4 py-3.5 sm:px-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-[#F2F2F7] dark:bg-white/[0.08] flex items-center justify-center shrink-0">
            <IconGoogleDrive className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <h3 className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                Google Drive
              </h3>
              <span
                data-testid="google-drive-status-badge"
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap ${statusColorClass}`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block w-2 h-2 rounded-full shrink-0 ${dotColorClass}`}
                />
                {statusText}
              </span>
            </div>
            <p className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] truncate mt-0.5">
              {effectiveEmail
                ? `${effectiveEmail} · Thư mục E-SMART POS`
                : 'Sao lưu đám mây vào thư mục E-SMART POS'}
            </p>
          </div>
        </div>

        {effectiveEmail && (
          <button
            type="button"
            onClick={handleDisconnectGoogleDrive}
            aria-label="Ngắt kết nối Google Drive"
            title="Ngắt kết nối"
            className="min-h-[34px] px-2.5 rounded-[10px] bg-[#F2F2F7] dark:bg-white/[0.08] hover:bg-[#FF3B30]/12 hover:text-[#D70015] text-[#6E6E73] dark:text-[#AEAEB2] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors active:scale-[0.96]"
          >
            <IconCloudOff className="w-3.5 h-3.5" />
            <span>Ngắt</span>
          </button>
        )}
      </div>

      {/* Connect / Re-auth or Primary Cloud Backup Actions */}
      <div className="px-4 py-3.5 sm:px-5 space-y-2.5">
        {!isTokenActive ? (
          <div className="space-y-2.5">
            {isNeedsReauth && (
              <div className="rounded-[13px] bg-[#FF9500]/10 border border-[#FF9500]/25 px-3 py-2 flex items-start gap-2 text-[11.5px] text-[#9C5700] dark:text-[#FFD60A]">
                <IconWarning className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">
                  Phiên Google Drive ({effectiveEmail}) cần đăng nhập lại để
                  tiếp tục đồng bộ và xem bản sao lưu đám mây.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleConnectGoogleDrive}
              disabled={isConnecting}
              data-testid="google-drive-connect-btn"
              className="w-full min-h-[46px] px-4 rounded-[13px] bg-white dark:bg-[#2C2C2E] hover:bg-[#FAFAFC] dark:hover:bg-[#3A3A3C] border border-black/[0.1] dark:border-white/[0.14] text-[#1C1C1E] dark:text-white text-[13.5px] font-semibold flex items-center justify-center gap-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all active:scale-[0.98] disabled:opacity-60"
            >
              {isConnecting ? (
                <>
                  <IconLoading className="w-4 h-4 animate-spin text-[#008080]" />
                  <span>Đang mở đăng nhập Google...</span>
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>
                    {isNeedsReauth
                      ? 'Kết nối lại Google Drive'
                      : 'Đăng nhập với Google'}
                  </span>
                </>
              )}
            </button>

            <p className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] leading-snug text-center">
              Chỉ truy cập thư mục <span className="font-semibold">E-SMART POS</span> do ứng dụng tạo trên Google Drive của bạn.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleBackupNowToDrive}
                disabled={isUploadingDrive || isBackingUp}
                data-testid="google-drive-backup-now-btn"
                className="min-h-[44px] px-3 rounded-[13px] bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] whitespace-nowrap"
              >
                {isUploadingDrive ? (
                  <>
                    <IconLoading className="w-4 h-4 animate-spin shrink-0" />
                    <span className="truncate">
                      {uploadProgress ? `${uploadProgress.percent}%` : 'Đang lưu...'}
                    </span>
                  </>
                ) : (
                  <>
                    <IconUpload className="w-4 h-4 shrink-0" />
                    <span className="truncate">Sao lưu lên Drive</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  void fetchDriveFileList({
                    createFolderIfMissing: true,
                    silent: false,
                  })
                }
                disabled={isLoadingFiles || isUploadingDrive}
                data-testid="google-drive-refresh-btn"
                className="min-h-[44px] px-3 rounded-[13px] bg-[#F2F2F7] dark:bg-white/[0.08] hover:bg-[#E5E5EA] dark:hover:bg-white/[0.14] disabled:opacity-60 text-[#1C1C1E] dark:text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] whitespace-nowrap"
              >
                <IconRefresh
                  className={`w-4 h-4 text-[#008080] shrink-0 ${
                    isLoadingFiles ? 'animate-spin' : ''
                  }`}
                />
                <span className="truncate">
                  {isLoadingFiles ? 'Đang tải...' : 'Làm mới Drive'}
                </span>
              </button>
            </div>

            {uploadProgress && (
              <div className="rounded-[12px] bg-[#008080]/[0.06] border border-[#008080]/15 px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#007070] dark:text-[#5EEAD4]">
                  <span className="truncate">{uploadProgress.stageLabel}</span>
                  <span className="tabular-nums font-bold shrink-0">
                    {uploadProgress.percent}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.1] overflow-hidden">
                  <div
                    className="h-full bg-[#008080] rounded-full transition-all duration-200"
                    style={{ width: `${Math.max(4, uploadProgress.percent)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {driveError && (
          <div className="rounded-[12px] bg-[#FF3B30]/10 border border-[#FF3B30]/20 px-3 py-2 flex items-start gap-2 text-[11.5px] text-[#D70015] dark:text-[#FF6961]">
            <IconError className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-snug">{driveError}</span>
          </div>
        )}
      </div>

      {/* Auto-sync toggle synced with Auto Backup schedule & retention */}
      <div className="px-4 py-3 sm:px-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold text-[#1C1C1E] dark:text-white truncate">
            Tự động đồng bộ Google Drive
          </div>
          <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] truncate">
            Chu kỳ {backupSettings.intervalDays} ngày · Lưu giữ{' '}
            {backupSettings.retentionCount} bản trên Drive
            {backupSettings.lastDriveBackupAt && (
              <>
                {' · '}
                Lần cuối{' '}
                {new Date(backupSettings.lastDriveBackupAt).toLocaleString(
                  'vi-VN',
                  {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  }
                )}
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={Boolean(backupSettings.googleDriveAutoBackup)}
          aria-label="Bật hoặc tắt tự động đồng bộ Google Drive"
          onClick={() => void handleToggleDriveAutoBackup()}
          className="min-h-[44px] flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] rounded-full"
        >
          <span
            className={`relative inline-flex h-[31px] w-[51px] items-center rounded-full transition-colors duration-200 ${
              backupSettings.googleDriveAutoBackup
                ? 'bg-[#008080]'
                : 'bg-[#E5E5EA] dark:bg-[#3A3A3C]'
            }`}
          >
            <span
              className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                backupSettings.googleDriveAutoBackup
                  ? 'translate-x-[22px]'
                  : 'translate-x-[2px]'
              }`}
            />
          </span>
        </button>
      </div>

      {/* Cloud Backups List (only shown when connected) */}
      {isTokenActive && (
        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          <div className="px-4 py-2.5 sm:px-5 bg-[#FAFAFC] dark:bg-white/[0.02] flex items-center justify-between gap-2 text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
            <span className="font-semibold text-[#1C1C1E] dark:text-white inline-flex items-center gap-1.5">
              <IconCloudCheck className="w-3.5 h-3.5 text-[#008080]" />
              <span>Bản sao lưu trên Drive</span>
            </span>
            <span className="tabular-nums">
              {driveFiles.length} bản · {formatBytes(totalCloudBytes)}
            </span>
          </div>

          {isLoadingFiles && driveFiles.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[#6E6E73] flex items-center justify-center gap-2">
              <IconLoading className="w-4 h-4 animate-spin text-[#008080]" />
              <span>Đang tải danh sách Google Drive...</span>
            </div>
          ) : driveFiles.length === 0 ? (
            <div className="px-5 py-6 text-center space-y-1">
              <p className="text-xs font-semibold text-[#1C1C1E] dark:text-white">
                Chưa có bản sao lưu trên Google Drive
              </p>
              <p className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                Nhấn &ldquo;Sao lưu lên Drive&rdquo; để đồng bộ dữ liệu đầu tiên
                vào thư mục E-SMART POS.
              </p>
            </div>
          ) : (
            driveFiles.slice(0, 15).map((file, idx) => {
              const dt = new Date(file.createdTime);
              const dateDisplay = dt.toLocaleDateString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              });
              const timeDisplay = dt.toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              });
              const isBusy = activeFileOp?.fileId === file.id;

              return (
                <div
                  key={file.id}
                  className={`px-4 py-3 sm:px-5 space-y-2 transition-colors ${
                    idx === 0 ? 'bg-[#008080]/[0.03]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px]">
                        <span className="font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                          {dateDisplay} · {timeDisplay}
                        </span>
                        {idx === 0 && (
                          <span className="text-[10.5px] font-semibold text-[#007070] dark:text-[#5EEAD4]">
                            · Mới nhất
                          </span>
                        )}
                        {file.encrypted && (
                          <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#C26A00]">
                            · <IconLock className="w-3 h-3" /> AES-256
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] font-mono text-[#6E6E73] dark:text-[#AEAEB2] truncate">
                        {file.name}
                      </div>

                      <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums flex flex-wrap items-center gap-x-1.5">
                        {file.receiptCount !== null && (
                          <>
                            <span>{file.receiptCount} HĐ</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {file.imageCount !== null && (
                          <>
                            <span>{file.imageCount} ảnh</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-medium text-[#1C1C1E] dark:text-white">
                          {formatBytes(file.size)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-0.5 text-[#1E8E3E]">
                          <IconCheck className="w-3 h-3" /> Đã đồng bộ
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(activeFileOp)}
                      onClick={() => void handleDownloadDriveFile(file)}
                      className="min-h-[36px] px-2 rounded-[10px] bg-[#F2F2F7] dark:bg-white/[0.08] hover:bg-[#E5E5EA] dark:hover:bg-white/[0.14] disabled:opacity-60 text-[#1C1C1E] dark:text-white text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 transition-all active:scale-[0.97]"
                    >
                      {isBusy && activeFileOp?.action === 'download' ? (
                        <IconLoading className="w-3.5 h-3.5 animate-spin text-[#008080]" />
                      ) : (
                        <IconDownload className="w-3.5 h-3.5 text-[#008080]" />
                      )}
                      <span>
                        {isBusy && activeFileOp?.action === 'download'
                          ? `${activeFileOp.percent ?? 0}%`
                          : 'Tải về'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(activeFileOp)}
                      onClick={() => void handleRestoreDriveFile(file)}
                      className="min-h-[36px] px-2 rounded-[10px] bg-[#008080]/10 hover:bg-[#008080]/16 disabled:opacity-60 text-[#007070] dark:text-[#5EEAD4] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 transition-all active:scale-[0.97]"
                    >
                      {isBusy && activeFileOp?.action === 'restore' ? (
                        <IconLoading className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <IconRestore className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isBusy && activeFileOp?.action === 'restore'
                          ? `${activeFileOp.percent ?? 0}%`
                          : 'Khôi phục'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(activeFileOp)}
                      onClick={() => void handleDeleteDriveFile(file)}
                      className="min-h-[36px] px-2 rounded-[10px] bg-[#FF3B30]/10 hover:bg-[#FF3B30]/16 disabled:opacity-60 text-[#D70015] dark:text-[#FF6961] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 transition-all active:scale-[0.97]"
                    >
                      {isBusy && activeFileOp?.action === 'delete' ? (
                        <IconLoading className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <IconDelete className="w-3.5 h-3.5" />
                      )}
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
