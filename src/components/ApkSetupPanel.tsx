import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCheck,
  CheckCircle2,
  Clock,
  CloudDownload,
  Download,
  ExternalLink,
  Github,
  HardDriveDownload,
  Loader2,
  Package,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  Smartphone,
  Tag,
} from 'lucide-react';
import {
  IconCheck,
  IconChevronDown,
  IconClose,
  IconCopy,
  IconDevice,
  IconDownload,
  IconError,
  IconLoading,
  IconRefresh,
  IconShare,
  IconShield,
  IconSuccess,
  IconWarning,
  IconTile,
} from './AppIcons';
import { DriverProfile } from '../types/receipt';
import {
  CURRENT_APP_BUILD_NUMBER,
  CURRENT_APP_VERSION_NAME,
} from '../data/changelog';
import {
  ApkDownloadProgress,
  GithubConnectionStatus,
  GithubLatestReleaseInfo,
  GithubRateLimitInfo,
  GithubReleaseSyncError,
  checkGithubConnectionStatus,
  compareWithInstalledVersion,
  downloadReleaseApkWithProgress,
  fetchLatestGithubRelease,
  formatBytesCompact,
  formatRateLimitResetLabel,
  formatReleaseDateVi,
  getCachedGithubRelease,
  getInstalledAppVersion,
  getShareableApkDownloadUrl,
} from '../utils/githubReleases';
import { getAndroidBridge } from '../utils/thermalPrinter';
import { BrandMark } from './BrandLogo';
import { ApkModalMode, ApkUpdateFlowModal } from './ApkUpdateModals';
import { ReleaseStatusIcon } from './ReleaseStatusIcon';
import {
  buildReleaseEntriesFromLatest,
  findNewestEligibleReleaseId,
  getCanonicalReleaseId,
  releaseBadgeStore,
} from '../utils/releaseBadgeStore';

interface ApkSetupPanelProps {
  profile: DriverProfile;
  onUpdateProfile: (next: DriverProfile) => void;
}

export const APK_META = {
  fileName: 'e-smart-pos-release.apk',
  targetPackageId: 'com.esmartpos.app',
  targetAppName: 'E-SMART POS',
  version: `${CURRENT_APP_VERSION_NAME} (build ${CURRENT_APP_BUILD_NUMBER})`,
  signerDn:
    'CN=E-SMART POS, OU=Release, O=E-SMART POS, L=My Duc, ST=Ha Noi, C=VN',
};

interface StatusTooltipBadgeProps {
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  tooltip: string;
  tone: 'blue' | 'green' | 'amber' | 'red' | 'teal';
  size?: number;
  spinning?: boolean;
  className?: string;
}

const STATUS_TONE_CLASSES: Record<
  'blue' | 'green' | 'amber' | 'red' | 'teal',
  { container: string; icon: string }
> = {
  blue: {
    container: 'bg-blue-50/95 hover:bg-blue-100/90 border-blue-200/90 text-blue-600 active:bg-blue-100',
    icon: 'text-blue-600',
  },
  green: {
    container: 'bg-emerald-50/95 hover:bg-emerald-100/90 border-emerald-200/90 text-emerald-600 active:bg-emerald-100',
    icon: 'text-emerald-600',
  },
  amber: {
    container: 'bg-amber-50/95 hover:bg-amber-100/90 border-amber-200/90 text-amber-600 active:bg-amber-100',
    icon: 'text-amber-600',
  },
  red: {
    container: 'bg-red-50/95 hover:bg-red-100/90 border-red-200/90 text-red-600 active:bg-red-100',
    icon: 'text-red-600',
  },
  teal: {
    container: 'bg-teal-50/95 hover:bg-teal-100/90 border-teal-200/90 text-[#008080] active:bg-teal-100',
    icon: 'text-[#008080]',
  },
};

export const StatusTooltipBadge: React.FC<StatusTooltipBadgeProps> = ({
  icon: IconComponent,
  tooltip,
  tone,
  size = 19,
  spinning = false,
  className = '',
}) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const timerRef = useRef<number | null>(null);

  const handleTrigger = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    setShowTooltip(true);
    timerRef.current = window.setTimeout(() => {
      setShowTooltip(false);
    }, 2200);
  }, []);

  const handleDismiss = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    setShowTooltip(false);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const colors = STATUS_TONE_CLASSES[tone] || STATUS_TONE_CLASSES.green;

  return (
    <div className="relative inline-flex items-center shrink-0">
      <button
        type="button"
        title={tooltip}
        aria-label={tooltip}
        onClick={handleTrigger}
        onPointerDown={handleTrigger}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={handleDismiss}
        onFocus={() => setShowTooltip(true)}
        onBlur={handleDismiss}
        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl border flex items-center justify-center transition-all duration-150 active:scale-90 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#008080] touch-manipulation select-none ${colors.container} ${className}`}
      >
        <IconComponent
          size={size}
          strokeWidth={2.1}
          className={`${colors.icon} ${spinning ? 'animate-spin' : ''} shrink-0`}
        />
      </button>

      {/* Floating Tooltip Bubble */}
      {showTooltip && (
        <div
          role="tooltip"
          className="absolute right-0 bottom-full mb-2 z-50 px-2.5 py-1 rounded-xl bg-slate-900/95 backdrop-blur text-white text-[11px] font-medium whitespace-nowrap shadow-xl pointer-events-none select-none transition-all duration-150 animate-in fade-in zoom-in-95"
        >
          {tooltip}
          <span className="absolute top-full right-3.5 -mt-0.5 border-4 border-transparent border-t-slate-900/95" />
        </div>
      )}
    </div>
  );
};


export const ApkSetupPanel: React.FC<ApkSetupPanelProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);

  const bridge = getAndroidBridge();
  const [installedVersion] = useState(() => getInstalledAppVersion());
  const [storageGranted, setStorageGranted] = useState<boolean | null>(() =>
    bridge?.hasStoragePermission ? bridge.hasStoragePermission() : null
  );
  const [canInstallPackages, setCanInstallPackages] = useState<boolean | null>(
    () => (bridge?.canRequestPackageInstalls ? bridge.canRequestPackageInstalls() : null)
  );

  // GitHub Releases sync state
  const [isCheckingRelease, setIsCheckingRelease] = useState(true);
  const [releaseInfo, setReleaseInfo] = useState<GithubLatestReleaseInfo | null>(
    () => getCachedGithubRelease()
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncErrorCode, setSyncErrorCode] = useState<string | null>(null);
  const [syncGuidance, setSyncGuidance] = useState<string | null>(null);
  const [syncRateLimit, setSyncRateLimit] = useState<GithubRateLimitInfo | null>(null);
  const [syncTokenConfigured, setSyncTokenConfigured] = useState<boolean | null>(null);
  const [isUsingCachedFallback, setIsUsingCachedFallback] = useState(false);

  // Diagnostic "Kiểm tra kết nối GitHub" state
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] =
    useState<GithubConnectionStatus | null>(null);

  // APK download & install confirmation state
  const [downloadProgress, setDownloadProgress] = useState<ApkDownloadProgress>({
    phase: 'idle',
    percent: 0,
    loadedBytes: 0,
    totalBytes: 0,
  });
  const [downloadedApkFile, setDownloadedApkFile] = useState<string | null>(null);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [installNoticeTone, setInstallNoticeTone] = useState<
    'info' | 'warning' | 'error'
  >('info');
  const [activeApkModal, setActiveApkModal] = useState<ApkModalMode>('none');
  const [expandedReleaseId, setExpandedReleaseId] = useState<string | null>(null);
  const [badgeTick, setBadgeTick] = useState(0);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const autoSwitchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return releaseBadgeStore.subscribe(() => {
      setBadgeTick((tick) => tick + 1);
    });
  }, []);

  const clearAutoSwitchTimer = useCallback(() => {
    if (autoSwitchTimerRef.current !== null) {
      window.clearTimeout(autoSwitchTimerRef.current);
      autoSwitchTimerRef.current = null;
    }
  }, []);

  const checkLatestRelease = useCallback(async (force = false) => {
    setIsCheckingRelease(true);
    setSyncError(null);
    setSyncErrorCode(null);
    setSyncGuidance(null);
    setSyncRateLimit(null);
    setSyncTokenConfigured(null);
    setIsUsingCachedFallback(false);
    try {
      const data = await fetchLatestGithubRelease({ force });
      setReleaseInfo(data);
      setSyncRateLimit(data.rateLimit || null);
      setSyncTokenConfigured(
        typeof data.tokenConfigured === 'boolean' ? data.tokenConfigured : null
      );
      releaseBadgeStore.setNetworkState(false, null);
    } catch (err) {
      const cached =
        (err instanceof GithubReleaseSyncError ? err.cachedFallback : null) ||
        getCachedGithubRelease();
      setReleaseInfo((prev) => {
        const preserved = prev || cached;
        if (preserved) {
          setIsUsingCachedFallback(true);
        }
        return preserved;
      });
      releaseBadgeStore.setNetworkState(
        true,
        err instanceof Error ? err.message : 'Không thể kết nối GitHub.'
      );
      if (err instanceof GithubReleaseSyncError) {
        setSyncError(err.message);
        setSyncErrorCode(err.code || 'SYNC_ERROR');
        setSyncGuidance(err.guidance || null);
        setSyncRateLimit(err.rateLimit || null);
        setSyncTokenConfigured(
          typeof err.tokenConfigured === 'boolean' ? err.tokenConfigured : null
        );
      } else if (err instanceof Error) {
        setSyncError(err.message);
        setSyncErrorCode('SYNC_ERROR');
      } else {
        setSyncError('Không thể kết nối GitHub.');
        setSyncErrorCode('NETWORK_ERROR');
      }
    } finally {
      setIsCheckingRelease(false);
    }
  }, []);

  const handleTestGithubConnection = async () => {
    if (isTestingConnection) return;
    setIsTestingConnection(true);
    try {
      const report = await checkGithubConnectionStatus({ force: true });
      setConnectionStatus(report);
      if (report.ok) {
        void checkLatestRelease(false);
      }
    } finally {
      setIsTestingConnection(false);
    }
  };

  useEffect(() => {
    void checkLatestRelease(false);
    return () => {
      clearAutoSwitchTimer();
      downloadAbortRef.current?.abort();
    };
  }, [checkLatestRelease, clearAutoSwitchTimer]);

  // Refresh Android permissions when returning from system settings
  useEffect(() => {
    const refreshPermissions = () => {
      if (bridge?.hasStoragePermission) {
        setStorageGranted(bridge.hasStoragePermission());
      }
      if (bridge?.canRequestPackageInstalls) {
        setCanInstallPackages(bridge.canRequestPackageInstalls());
      }
    };
    window.addEventListener('focus', refreshPermissions);
    document.addEventListener('visibilitychange', refreshPermissions);
    return () => {
      window.removeEventListener('focus', refreshPermissions);
      document.removeEventListener('visibilitychange', refreshPermissions);
    };
  }, [bridge]);

  const handleOpenInstallPermissionSettings = () => {
    bridge?.openInstallUnknownAppsSettings?.();
    window.setTimeout(() => {
      if (bridge?.canRequestPackageInstalls) {
        setCanInstallPackages(bridge.canRequestPackageInstalls());
      }
    }, 1200);
  };

  const comparisonStatus = releaseInfo
    ? compareWithInstalledVersion(releaseInfo, installedVersion)
    : null;

  const shareableApkUrl = getShareableApkDownloadUrl(releaseInfo);
  const apkAsset = releaseInfo?.apkAsset ?? null;

  const handleCopyApkLink = async () => {
    if (!shareableApkUrl) return;
    try {
      await navigator.clipboard.writeText(shareableApkUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleShareApkLink = async () => {
    if (!shareableApkUrl) return;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Cài đặt E-SMART POS ${releaseInfo?.versionName || ''} (.APK)`.trim(),
          text: `Tải trực tiếp tệp ${apkAsset?.name || APK_META.fileName} từ GitHub Releases:`,
          url: shareableApkUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyApkLink();
  };

  const releaseEntries = buildReleaseEntriesFromLatest(releaseInfo);
  const newestEligibleReleaseId = findNewestEligibleReleaseId(
    releaseEntries,
    installedVersion
  );
  const latestEntryRef =
    releaseEntries.find((entry) => entry.isLatestAsset) ||
    releaseEntries[0] ||
    null;
  const activeReleaseId = latestEntryRef
    ? getCanonicalReleaseId(latestEntryRef)
    : releaseInfo
      ? getCanonicalReleaseId({
          repository: releaseInfo.repository,
          tagName: releaseInfo.tagName,
          versionName: releaseInfo.versionName,
          versionCode: releaseInfo.versionCode,
        })
      : null;

  // Resolve latest badge reactively whenever releaseBadgeStore emits (badgeTick)
  void badgeTick;
  const latestBadge =
    latestEntryRef && releaseInfo
      ? releaseBadgeStore.resolveBadge(
          latestEntryRef,
          installedVersion,
          newestEligibleReleaseId
        )
      : null;

  const handleDownloadReleaseApk = async () => {
    if (!releaseInfo?.apkAsset || downloadProgress.phase === 'downloading') {
      return;
    }

    const trackingId =
      activeReleaseId ||
      getCanonicalReleaseId({
        repository: releaseInfo.repository,
        tagName: releaseInfo.tagName,
        versionName: releaseInfo.versionName,
        versionCode: releaseInfo.versionCode,
      });

    clearAutoSwitchTimer();
    setInstallNotice(null);
    setInstallNoticeTone('info');
    setDownloadedApkFile(null);
    setDownloadProgress({
      phase: 'downloading',
      percent: 0,
      loadedBytes: 0,
      totalBytes: releaseInfo.apkAsset.size || 0,
      message: 'Đang kết nối tới GitHub Releases...',
    });
    releaseBadgeStore.setDownloadState(
      trackingId,
      'downloading',
      'Đang kết nối tới GitHub Releases...'
    );
    setActiveApkModal('download');

    const controller = new AbortController();
    downloadAbortRef.current = controller;

    try {
      const result = await downloadReleaseApkWithProgress({
        release: releaseInfo,
        onProgress: (p) => {
          setDownloadProgress(p);
          if (p.phase === 'downloading') {
            releaseBadgeStore.setDownloadState(
              trackingId,
              'downloading',
              p.message
            );
          } else if (p.phase === 'completed') {
            releaseBadgeStore.setDownloadState(
              trackingId,
              'success',
              p.message
            );
          } else if (p.phase === 'error') {
            releaseBadgeStore.setDownloadState(
              trackingId,
              'error',
              p.message
            );
          } else if (p.phase === 'cancelled') {
            // Reset runtime state without erasing unviewed NEW flag
            releaseBadgeStore.setDownloadState(trackingId, 'idle');
          }
        },
        abortController: controller,
      });

      const resolvedSavedName =
        result.savedFileName || releaseInfo.apkAsset.name || APK_META.fileName;
      if (result.mode === 'android-native' && result.savedFileName) {
        setDownloadedApkFile(result.savedFileName);
        if (bridge?.canRequestPackageInstalls) {
          setCanInstallPackages(bridge.canRequestPackageInstalls());
        }
      } else {
        setDownloadedApkFile(resolvedSavedName);
      }

      releaseBadgeStore.setDownloadState(
        trackingId,
        'success',
        'Đã tải xuống hoàn tất.'
      );

      // Gentle haptic confirmation when supported and motion is allowed
      try {
        const reduceMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (!reduceMotion && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([18, 40, 24]);
        }
      } catch {
        // Ignore unsupported vibration API errors
      }

      // Seamlessly transition single popup from Download Completed -> Ready to Install
      clearAutoSwitchTimer();
      autoSwitchTimerRef.current = window.setTimeout(() => {
        autoSwitchTimerRef.current = null;
        setActiveApkModal((prev) => (prev === 'download' ? 'install' : prev));
      }, 650);
    } catch (err) {
      if (
        err instanceof GithubReleaseSyncError &&
        err.code === 'CANCELLED'
      ) {
        releaseBadgeStore.setDownloadState(trackingId, 'idle');
      } else {
        releaseBadgeStore.setDownloadState(
          trackingId,
          'error',
          err instanceof Error ? err.message : 'Không thể tải APK từ GitHub.'
        );
      }
    } finally {
      downloadAbortRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    clearAutoSwitchTimer();
    downloadAbortRef.current?.abort();
    bridge?.cancelApkDownload?.();
  };

  const handleCloseApkModal = () => {
    clearAutoSwitchTimer();
    setActiveApkModal('none');
  };

  const handleConfirmInstallDownloadedApk = () => {
    if (!downloadedApkFile || !bridge?.installDownloadedApk) return;
    if (bridge.canRequestPackageInstalls && !bridge.canRequestPackageInstalls()) {
      setCanInstallPackages(false);
      setInstallNoticeTone('warning');
      setInstallNotice(
        'Thiết bị chưa cấp quyền "Cài đặt ứng dụng không xác định" cho E-SMART POS. Hãy bật quyền này rồi nhấn Cài đặt ngay.'
      );
      bridge.openInstallUnknownAppsSettings?.();
      return;
    }
    const res = bridge.installDownloadedApk(downloadedApkFile);
    if (res === 'NEED_PERMISSION' || res === 'INSTALL_PERMISSION_REQUIRED') {
      setCanInstallPackages(false);
      setInstallNoticeTone('warning');
      setInstallNotice(
        'Đang mở Cài đặt Android để cấp quyền cài đặt APK. Sau khi bật, quay lại và nhấn "Cài đặt ngay".'
      );
    } else if (res.startsWith('ERR:')) {
      setInstallNoticeTone('error');
      setInstallNotice(res.slice(4) || 'Không thể mở trình cài đặt APK.');
    } else {
      setInstallNoticeTone('info');
      setInstallNotice('Đã mở trình cài đặt gói APK của hệ thống Android.');
    }
  };

  const isDownloading = downloadProgress.phase === 'downloading';

  const getSyncErrorTitle = (code: string | null, fallbackMsg: string): string => {
    switch (code) {
      case 'REPO_NOT_FOUND':
      case 'REPO_NOT_FOUND_OR_PRIVATE':
      case 'REPO_OR_RELEASE_NOT_FOUND':
      case 'INVALID_REPO_FORMAT':
      case 'REPO_NOT_CONFIGURED':
        return 'Repository không tồn tại';
      case 'GITHUB_FORBIDDEN':
      case 'GITHUB_TOKEN_INVALID':
        return 'Không có quyền truy cập';
      case 'NO_RELEASE_FOUND':
      case 'RELEASE_UNPUBLISHED':
        return 'Chưa có Release';
      case 'NO_APK_ASSET':
        return 'Không tìm thấy APK';
      case 'GITHUB_RATE_LIMITED':
        return 'GitHub API hết hạn mức';
      default:
        return fallbackMsg;
    }
  };

  return (
    <div className="space-y-5 pb-10">
      {/* A. Header / Tiêu đề trang Cập nhật APK */}
      <div className="flex items-center justify-between gap-3 bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-[#008080]">
            <CloudDownload className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              Cập nhật APK
            </h1>
            <p className="text-xs text-slate-500">
              Quản lý phiên bản &amp; đồng bộ GitHub Releases
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleTestGithubConnection()}
            disabled={isTestingConnection || isDownloading}
            title="Kiểm tra kết nối GitHub"
            className="h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-60 active:scale-95 transition-all shadow-sm"
          >
            <IconShield
              className={`w-4 h-4 text-[#008080] ${isTestingConnection ? 'animate-pulse' : ''}`}
            />
            <span className="hidden sm:inline">Kiểm tra kết nối</span>
          </button>

          <button
            type="button"
            onClick={() => void checkLatestRelease(true)}
            disabled={isCheckingRelease || isDownloading}
            aria-label="Làm mới kiểm tra phiên bản"
            title="Kiểm tra phiên bản mới"
            className="w-10 h-10 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-[#008080] inline-flex items-center justify-center shrink-0 disabled:opacity-60 active:scale-95 transition-all shadow-sm"
          >
            <IconRefresh
              className={`w-4 h-4 ${isCheckingRelease ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* B. Thẻ phiên bản hiện tại (Current Version Card) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <BrandMark
              size={48}
              label="E-SMART POS"
              className="w-12 h-12 rounded-2xl shadow-inner shrink-0"
            />
            <div>
              <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                Ứng dụng di động
              </div>
              <h2 className="text-base font-bold text-slate-900">
                {APK_META.targetAppName}
              </h2>
            </div>
          </div>
          <StatusTooltipBadge
            icon={Smartphone}
            tooltip="Đang sử dụng"
            tone="blue"
            size={19}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="bg-slate-50/80 rounded-xl p-3 border border-slate-100">
            <div className="text-slate-500 mb-1">Phiên bản hiện tại</div>
            <div className="font-bold text-slate-900 tabular-nums text-sm">
              v{installedVersion.versionName}
            </div>
          </div>
          <div className="bg-slate-50/80 rounded-xl p-3 border border-slate-100">
            <div className="text-slate-500 mb-1">Build Code</div>
            <div className="font-bold text-[#008080] tabular-nums text-sm">
              Build {installedVersion.versionCode}
            </div>
          </div>
          <div className="bg-slate-50/80 rounded-xl p-3 border border-slate-100 col-span-2 sm:col-span-1">
            <div className="text-slate-500 mb-1">Mã định danh gói</div>
            <div className="font-mono font-medium text-slate-800 truncate">
              {APK_META.targetPackageId}
            </div>
          </div>
        </div>
      </div>

      {/* C. Thẻ kiểm tra cập nhật (Check Update Card) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-50 flex items-center justify-center text-[#008080]">
              <CloudDownload className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              Trạng thái kiểm tra cập nhật
            </h3>
          </div>
          {isCheckingRelease ? (
            <StatusTooltipBadge
              icon={Loader2}
              tooltip="Đang kiểm tra cập nhật..."
              tone="amber"
              size={19}
              spinning
            />
          ) : syncError ? (
            <StatusTooltipBadge
              icon={AlertTriangle}
              tooltip="Lỗi kết nối GitHub"
              tone="red"
              size={19}
            />
          ) : comparisonStatus === 'update-available' ? (
            <StatusTooltipBadge
              icon={CloudDownload}
              tooltip="Có bản cập nhật mới"
              tone="teal"
              size={19}
            />
          ) : (
            <StatusTooltipBadge
              icon={BadgeCheck}
              tooltip="Phiên bản mới nhất"
              tone="green"
              size={19}
            />
          )}
        </div>

        {/* Sync Status Banners */}
        {isCheckingRelease ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-center gap-3 text-xs text-slate-700">
            <IconLoading className="w-5 h-5 text-[#008080] animate-spin shrink-0" />
            <div>
              <div className="font-semibold text-slate-900">Đang kết nối GitHub Releases...</div>
              <p className="text-slate-500 mt-0.5">Đang lấy thông tin bản phát hành mới nhất từ kho lưu trữ riêng.</p>
            </div>
          </div>
        ) : syncError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/90 p-4 space-y-2 text-xs text-red-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <IconError className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                <div className="space-y-1 leading-relaxed">
                  <div className="font-semibold">
                    {getSyncErrorTitle(syncErrorCode, syncError)}
                  </div>
                  <p className="opacity-90">{syncError}</p>
                  {syncGuidance && <p className="font-medium opacity-90">{syncGuidance}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void checkLatestRelease(true)}
                className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-800 hover:bg-red-100 shrink-0"
              >
                Thử lại
              </button>
            </div>
          </div>
        ) : releaseInfo ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block mb-0.5">Phiên bản Release</span>
                <span className="font-bold text-slate-900 font-mono">
                  {releaseInfo.tagName}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block mb-0.5">Ngày phát hành</span>
                <span className="font-medium text-slate-800">
                  {formatReleaseDateVi(releaseInfo.publishedAt)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block mb-0.5">Dung lượng APK</span>
                <span className="font-medium text-slate-800 font-mono">
                  {apkAsset ? formatBytesCompact(apkAsset.size) : 'Chưa có tệp'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block mb-0.5">Tệp Assets</span>
                <span className="font-medium text-slate-800 truncate block font-mono">
                  {apkAsset?.name || 'e-smart-pos.apk'}
                </span>
              </div>
            </div>

            {/* Release Notes Button / Accordion */}
            {releaseInfo.releaseNotes && (
              <div className="pt-2 border-t border-slate-200/60">
                <button
                  type="button"
                  onClick={() => setShowReleaseNotes((prev) => !prev)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-[#008080] hover:text-[#006a6a]"
                >
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Xem ghi chú phát hành (Release Notes)</span>
                  </span>
                  <IconChevronDown
                    className={`w-4 h-4 transition-transform ${showReleaseNotes ? 'rotate-180' : ''}`}
                  />
                </button>
                {showReleaseNotes && (
                  <div className="mt-2 p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                    {releaseInfo.releaseNotes}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}

        {/* D. Nút cập nhật APK (Download trigger & deferred install shortcut) */}
        <div className="space-y-3 pt-2">
          {/* Compact shortcut when user deferred installation via "Để sau" */}
          {downloadedApkFile &&
            bridge?.installDownloadedApk &&
            activeApkModal === 'none' && (
              <button
                type="button"
                onClick={() => {
                  setInstallNotice(null);
                  setActiveApkModal('install');
                }}
                className="w-full rounded-2xl border border-teal-200/90 bg-teal-50/85 hover:bg-teal-50 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.99]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#008080] text-white flex items-center justify-center shrink-0">
                    <PackageCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-teal-950 truncate">
                      Sẵn sàng cài đặt · {releaseInfo?.tagName || downloadedApkFile}
                    </div>
                    <div className="text-[11px] text-teal-800/80 font-mono truncate">
                      {downloadedApkFile}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#008080] whitespace-nowrap shrink-0">
                  Cài đặt
                </span>
              </button>
            )}

          {/* Main Action Pill Button */}
          <button
            type="button"
            onClick={() => void handleDownloadReleaseApk()}
            disabled={!apkAsset || isCheckingRelease || isDownloading}
            className="w-full min-h-[50px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold flex items-center justify-center gap-2.5 px-5 shadow-md active:scale-[0.99] transition-all text-sm"
          >
            {isDownloading ? (
              <>
                <IconLoading className="w-5 h-5 animate-spin" />
                <span>Đang tải xuống ({downloadProgress.percent}%)...</span>
              </>
            ) : comparisonStatus === 'update-available' ? (
              <>
                <HardDriveDownload className="w-5 h-5" />
                <span>Tải xuống và cập nhật ({apkAsset ? formatBytesCompact(apkAsset.size) : ''})</span>
              </>
            ) : (
              <>
                <IconDownload className="w-5 h-5" />
                <span>
                  {apkAsset
                    ? `Tải tệp APK mới nhất (${formatBytesCompact(apkAsset.size)})`
                    : 'Chưa có tệp APK trong Release Assets'}
                </span>
              </>
            )}
          </button>

          {/* Share & Copy Link Utilities */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleShareApkLink()}
              disabled={!shareableApkUrl}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <IconShare className="w-4 h-4 text-[#008080]" />
              <span>Chia sẻ link APK</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyApkLink()}
              disabled={!shareableApkUrl}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              {copiedLink ? (
                <>
                  <IconCheck className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">Đã sao chép</span>
                </>
              ) : (
                <>
                  <IconCopy className="w-4 h-4 text-slate-500" />
                  <span>Sao chép link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* E. Lịch sử phiên bản & Tải lại (Minimalist single-line iOS layout) */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1C1C1E] shadow-sm overflow-hidden">
        {/* Card Header */}
        <div className="px-4 py-3.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.06]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/50 flex items-center justify-center text-[#008080] dark:text-[#5EEAD4] shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Lịch sử phiên bản &amp; Tải lại
              </h3>
              {releaseEntries.length > 0 && (
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                  · {releaseEntries.length}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void checkLatestRelease(true)}
            disabled={isCheckingRelease || isDownloading}
            aria-label="Làm mới danh sách phiên bản"
            title="Làm mới dữ liệu phiên bản"
            className="w-9 h-9 rounded-xl bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-slate-600 dark:text-slate-300 inline-flex items-center justify-center shrink-0 disabled:opacity-50 active:scale-95 transition-all"
          >
            <RefreshCw
              className={`w-4 h-4 ${isCheckingRelease ? 'animate-spin text-[#008080] dark:text-[#5EEAD4]' : ''}`}
            />
          </button>
        </div>

        {/* Khu vực 1: Lịch sử phiên bản (1 dòng ngang / phiên bản, nhấn để mở rộng) */}
        <div className="bg-white dark:bg-[#1C1C1E]">
          {isCheckingRelease && releaseEntries.length === 0 ? (
            <div className="px-4 py-6 flex items-center justify-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#008080] dark:text-[#5EEAD4] shrink-0" />
              <span>Đang tải lịch sử phiên bản từ GitHub...</span>
            </div>
          ) : syncError && releaseEntries.length === 0 ? (
            <div className="px-4 py-4 flex items-center justify-between gap-3 text-xs bg-red-50/70 dark:bg-red-950/25">
              <div className="flex items-start gap-2.5 min-w-0 text-red-800 dark:text-red-200">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold truncate">
                    {getSyncErrorTitle(syncErrorCode, syncError)}
                  </div>
                  <p className="text-[11px] opacity-85 line-clamp-2 mt-0.5">
                    {syncError}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void checkLatestRelease(true)}
                className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-white/[0.08] border border-red-200 dark:border-red-800/80 text-red-700 dark:text-red-200 font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-all"
              >
                Thử lại
              </button>
            </div>
          ) : releaseEntries.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Chưa có dữ liệu lịch sử phiên bản.
            </div>
          ) : (
            <>
              {syncError && isUsingCachedFallback && (
                <div className="px-4 py-2 bg-amber-50/85 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/50 flex items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                  <span className="truncate flex items-center gap-1.5 min-w-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="truncate">
                      {getSyncErrorTitle(syncErrorCode, syncError)} · Đang hiển thị bản lưu
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void checkLatestRelease(true)}
                    disabled={isCheckingRelease}
                    aria-label="Thử đồng bộ lại"
                    className="font-semibold text-amber-800 dark:text-amber-200 hover:underline whitespace-nowrap shrink-0"
                  >
                    Thử lại
                  </button>
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {releaseEntries.map((entry) => {
                  const badge = releaseBadgeStore.resolveBadge(
                    entry,
                    installedVersion,
                    newestEligibleReleaseId
                  );
                  const isExpanded = expandedReleaseId === badge.releaseId;
                  const shortDate = entry.publishedAt
                    ? (() => {
                        const dt = new Date(entry.publishedAt);
                        return Number.isNaN(dt.getTime())
                          ? ''
                          : dt.toLocaleDateString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                            });
                      })()
                    : '';
                  const isLatestRow = Boolean(entry.isLatestAsset);
                  const isOlderRow = !isLatestRow && !badge.isNewerThanInstalled;

                  return (
                    <div
                      key={badge.releaseId}
                      data-history-release-id={badge.releaseId}
                      data-history-state={badge.state}
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => {
                          releaseBadgeStore.markViewed(badge.releaseId);
                          setExpandedReleaseId((prev) =>
                            prev === badge.releaseId ? null : badge.releaseId
                          );
                        }}
                        className={`w-full min-h-[52px] px-3.5 sm:px-4 py-2.5 flex items-center gap-2.5 text-left transition-colors active:bg-slate-100/80 dark:active:bg-white/[0.06] ${
                          isExpanded
                            ? 'bg-slate-50/90 dark:bg-white/[0.04]'
                            : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        {/* Left: version icon */}
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isLatestRow || badge.state === 'new'
                              ? 'bg-teal-50 dark:bg-teal-950/50 text-[#008080] dark:text-[#5EEAD4]'
                              : 'bg-slate-100 dark:bg-white/[0.06] text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          <Tag className="w-3.5 h-3.5" strokeWidth={2.2} />
                        </span>

                        {/* Middle: single horizontal line (version + compact date) */}
                        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-hidden">
                          <span
                            className={`font-mono text-[13px] whitespace-nowrap shrink-0 tabular-nums ${
                              isOlderRow
                                ? 'font-medium text-slate-600 dark:text-slate-300'
                                : 'font-bold text-slate-900 dark:text-white'
                            }`}
                          >
                            {entry.tagName}
                          </span>
                          {shortDate && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600 shrink-0"
                              >
                                ·
                              </span>
                              <span className="text-[12px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                {shortDate}
                              </span>
                            </>
                          )}
                        </div>

                        {/* Right: NEW / MỚI NHẤT / live state badge */}
                        <div className="flex items-center gap-2 shrink-0">
                          {badge.state === 'new' ||
                          badge.state === 'downloading' ||
                          badge.state === 'success' ||
                          badge.state === 'error' ? (
                            <ReleaseStatusIcon
                              state={badge.state}
                              sizeClass={badge.state === 'new' ? 'w-8 h-7' : 'w-7 h-7'}
                              onRetry={
                                badge.state === 'error' && isLatestRow
                                  ? () => void handleDownloadReleaseApk()
                                  : undefined
                              }
                            />
                          ) : isLatestRow ? (
                            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                              Mới nhất
                            </span>
                          ) : badge.state === 'viewed' ? (
                            <ReleaseStatusIcon state="viewed" sizeClass="w-6 h-6" />
                          ) : null}

                          <IconChevronDown
                            className={`w-4 h-4 text-slate-400 dark:text-slate-500 transition-transform duration-200 shrink-0 ${
                              isExpanded ? 'rotate-180 text-[#008080] dark:text-[#5EEAD4]' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {/* Expanded Details (only visible when row is expanded) */}
                      {isExpanded && (
                        <div className="px-3.5 sm:px-4 pb-3.5 pt-2.5 bg-slate-50/80 dark:bg-white/[0.03] border-t border-slate-100 dark:border-white/[0.05] text-xs space-y-2.5 apk-view-swap">
                          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                            <div className="min-w-0">
                              <span className="text-slate-400 dark:text-slate-500 block">
                                Phát hành
                              </span>
                              <span className="font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                                {formatReleaseDateVi(entry.publishedAt)}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <span className="text-slate-400 dark:text-slate-500 block">
                                Dung lượng
                              </span>
                              <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                                {entry.apkSize ? formatBytesCompact(entry.apkSize) : '—'}
                              </span>
                            </div>
                            {entry.versionCode ? (
                              <div className="min-w-0">
                                <span className="text-slate-400 dark:text-slate-500 block">
                                  Build
                                </span>
                                <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                                  {entry.versionCode}
                                </span>
                              </div>
                            ) : null}
                            {entry.apkName ? (
                              <div className="min-w-0">
                                <span className="text-slate-400 dark:text-slate-500 block">
                                  Tệp APK
                                </span>
                                <span className="font-mono text-slate-700 dark:text-slate-200 truncate block">
                                  {entry.apkName}
                                </span>
                              </div>
                            ) : null}
                          </div>

                          {entry.prerelease && (
                            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              Bản thử nghiệm (Pre-release)
                            </div>
                          )}

                          {isLatestRow && releaseInfo?.releaseNotes && (
                            <div className="pt-2 border-t border-slate-200/60 dark:border-white/[0.06] text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-32 overflow-y-auto">
                              {releaseInfo.releaseNotes}
                            </div>
                          )}

                          <div className="pt-1 flex items-center justify-end gap-2">
                            {isLatestRow && apkAsset ? (
                              <button
                                type="button"
                                onClick={() => void handleDownloadReleaseApk()}
                                disabled={isDownloading}
                                className="min-h-[34px] px-3 rounded-lg bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-95"
                              >
                                {isDownloading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                <span>{isDownloading ? 'Đang tải...' : 'Tải APK bản này'}</span>
                              </button>
                            ) : entry.directAssetUrl ? (
                              <a
                                href={entry.directAssetUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.06] hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-95"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4]" />
                                <span>Tải tệp APK</span>
                              </a>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Khu vực 2: Tải lại (tách biệt rõ ràng: làm mới dữ liệu vs. tải xuống APK) */}
        <div
          data-redownload-release-id={latestBadge?.releaseId || 'none'}
          data-redownload-state={latestBadge?.state || (syncError ? 'error' : isCheckingRelease ? 'downloading' : 'idle')}
          className="px-3.5 sm:px-4 py-3 border-t border-slate-100 dark:border-white/[0.06] bg-slate-50/75 dark:bg-white/[0.03] flex items-center justify-between gap-3"
        >
          <div className="min-w-0 flex-1 flex items-center gap-2.5">
            <ReleaseStatusIcon
              state={
                isCheckingRelease
                  ? 'downloading'
                  : latestBadge?.state === 'downloading'
                    ? 'downloading'
                    : latestBadge?.state === 'success'
                      ? 'success'
                      : latestBadge?.state === 'error' || (syncError && !releaseInfo)
                        ? 'error'
                        : latestBadge?.state || 'idle'
              }
              isLatestIdle={Boolean(releaseInfo && !latestBadge?.isNewerThanInstalled)}
              sizeClass="w-8 h-8"
              onRetry={
                latestBadge?.state === 'error'
                  ? () => void handleDownloadReleaseApk()
                  : syncError && !releaseInfo
                    ? () => void checkLatestRelease(true)
                    : undefined
              }
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {isCheckingRelease
                  ? 'Đang kiểm tra...'
                  : latestBadge?.state === 'downloading'
                    ? `Đang tải (${downloadProgress.percent}%)`
                    : latestBadge?.state === 'success'
                      ? 'Hoàn tất tải xuống'
                      : latestBadge?.state === 'error'
                        ? 'Tải xuống thất bại'
                        : syncError && !releaseInfo
                          ? 'Kiểm tra thất bại'
                          : releaseInfo
                            ? `Tải lại ${releaseInfo.tagName}`
                            : 'Tải lại APK'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {isCheckingRelease
                  ? 'Đang đồng bộ từ GitHub Releases'
                  : latestBadge?.state === 'downloading'
                    ? `${formatBytesCompact(downloadProgress.loadedBytes)}${downloadProgress.totalBytes > 0 ? ` / ${formatBytesCompact(downloadProgress.totalBytes)}` : ''}`
                    : latestBadge?.state === 'error'
                      ? latestBadge.errorMessage || 'Nhấn biểu tượng thử lại'
                      : syncError && !releaseInfo
                        ? getSyncErrorTitle(syncErrorCode, syncError)
                        : apkAsset
                          ? `${formatBytesCompact(apkAsset.size)} · ${apkAsset.name}`
                          : 'Chưa có tệp APK để tải'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {syncError && !releaseInfo ? (
              <button
                type="button"
                onClick={() => void checkLatestRelease(true)}
                disabled={isCheckingRelease}
                aria-label="Thử kiểm tra lại phiên bản"
                title="Thử kiểm tra lại phiên bản"
                className="h-10 px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white inline-flex items-center justify-center gap-1.5 text-xs font-semibold shadow-sm disabled:opacity-50 active:scale-95 transition-all"
              >
                <RotateCcw className={`w-4 h-4 ${isCheckingRelease ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Thử lại</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (latestBadge?.releaseId) {
                    releaseBadgeStore.markViewed(latestBadge.releaseId);
                  }
                  void handleDownloadReleaseApk();
                }}
                disabled={!apkAsset || isCheckingRelease || isDownloading}
                aria-label={
                  latestBadge?.state === 'error'
                    ? 'Thử tải lại APK'
                    : 'Tải lại tệp APK'
                }
                title={
                  latestBadge?.state === 'error'
                    ? 'Thử tải lại APK'
                    : 'Tải xuống tệp APK'
                }
                className={`h-10 px-3.5 rounded-xl text-white inline-flex items-center justify-center gap-1.5 text-xs font-semibold shadow-sm disabled:opacity-50 active:scale-95 transition-all ${
                  latestBadge?.state === 'error'
                    ? 'bg-red-600 hover:bg-red-700'
                    : latestBadge?.state === 'success'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-[#008080] hover:bg-[#006a6a]'
                }`}
              >
                {isDownloading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : latestBadge?.state === 'error' ? (
                  <RotateCcw className="w-4 h-4" />
                ) : latestBadge?.state === 'success' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">
                  {isDownloading
                    ? `${downloadProgress.percent}%`
                    : latestBadge?.state === 'error'
                      ? 'Thử lại'
                      : latestBadge?.state === 'success'
                        ? 'Đã tải'
                        : 'Tải APK'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* F. Thông tin kết nối GitHub (GitHub Connection Compact Card) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Github className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Thông tin kết nối GitHub
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                itmyduc/E-SMART-POS (Private)
              </p>
            </div>
          </div>
          <StatusTooltipBadge
            icon={ShieldCheck}
            tooltip="Bảo mật"
            tone="green"
            size={19}
          />
        </div>

        <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100 text-xs space-y-2 text-slate-600">
          <div className="flex items-center justify-between">
            <span>Repository chính thức:</span>
            <span className="font-mono font-semibold text-slate-900">itmyduc/E-SMART-POS</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Chế độ phân phối:</span>
            <span className="font-medium text-teal-700">GitHub Releases Assets</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Xác thực máy chủ:</span>
            <span className="font-medium text-emerald-700">Server Proxy Secret (An toàn)</span>
          </div>
        </div>

        {connectionStatus && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5 font-mono">
            <div className="text-slate-700 font-semibold font-sans">Trạng thái chẩn đoán gần nhất:</div>
            <div className="text-slate-500 truncate">
              {connectionStatus.ok ? 'Kết nối thành công' : connectionStatus.error || 'Lỗi kết nối'}
              {connectionStatus.latestTag ? ` · v${connectionStatus.latestTag}` : ''}
            </div>
          </div>
        )}
      </div>

      {/* Unified Glassmorphism Popups: GitHub Download & APK Install Confirmation */}
      <ApkUpdateFlowModal
        mode={activeApkModal}
        releaseInfo={releaseInfo}
        installedVersion={installedVersion}
        downloadProgress={downloadProgress}
        downloadedApkFile={downloadedApkFile}
        isLatestRelease={Boolean(
          releaseInfo &&
            (comparisonStatus === 'update-available' ||
              comparisonStatus === 'up-to-date')
        )}
        isNativeAndroidInstaller={Boolean(
          downloadedApkFile && bridge?.installDownloadedApk
        )}
        canInstallPackages={canInstallPackages}
        installNotice={installNotice}
        installNoticeTone={installNoticeTone}
        onCancelDownload={handleCancelDownload}
        onRetryDownload={() => void handleDownloadReleaseApk()}
        onClose={handleCloseApkModal}
        onConfirmInstall={handleConfirmInstallDownloadedApk}
        onOpenPermissionSettings={handleOpenInstallPermissionSettings}
        onSwitchToInstall={() => {
          clearAutoSwitchTimer();
          setActiveApkModal('install');
        }}
      />
    </div>
  );
};
