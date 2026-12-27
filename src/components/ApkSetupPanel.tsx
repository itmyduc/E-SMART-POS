import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  History,
  Info,
  Loader2,
  Package,
  PackageCheck,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Tag,
  TrendingUp,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  IconCheck,
  IconChevronDown,
  IconClose,
  IconCloudCheck,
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
import { useAppNotify } from './ui/AppNotificationProvider';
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
import { detectAppPlatform } from '../utils/platformDetection';
import { BrandMark } from './BrandLogo';
import { ApkModalMode, ApkUpdateFlowModal } from './ApkUpdateModals';
import { ReleaseLatestBadge, ReleaseStatusIcon } from './ReleaseStatusIcon';
import { WebAppUpdateCard } from './WebAppUpdateCard';
import {
  buildReleaseEntriesFromLatest,
  findNewestEligibleReleaseId,
  getCanonicalReleaseId,
  releaseBadgeStore,
} from '../utils/releaseBadgeStore';
import {
  MAX_VISIBLE_RELEASES,
  getVisibleReleases,
  parseRealReleaseNotes,
  sortReleasesNewestFirst,
} from '../utils/releaseNotesParser';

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
  const notify = useAppNotify();
  const [copiedLink, setCopiedLink] = useState(false);
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);

  const bridge = getAndroidBridge();
  const isAndroidApk = useMemo(() => detectAppPlatform().isAndroidApk, []);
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
  const [expandedReleaseIds, setExpandedReleaseIds] = useState<Set<string>>(
    () => new Set()
  );
  const [showAllReleases, setShowAllReleases] = useState(false);
  const [badgeTick, setBadgeTick] = useState(0);

  const toggleReleaseExpanded = useCallback((releaseId: string) => {
    releaseBadgeStore.markViewed(releaseId);
    setExpandedReleaseIds((prev) => {
      const next = new Set(prev);
      if (next.has(releaseId)) {
        next.delete(releaseId);
      } else {
        next.add(releaseId);
      }
      return next;
    });
  }, []);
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
        notify.success(
          report.latestTag
            ? `Kết nối GitHub Releases thành công (${report.latestTag}).`
            : 'Kết nối máy chủ GitHub Releases ổn định.',
          {
            title: 'Kết nối GitHub ổn định',
            icon: <IconCloudCheck className="w-5 h-5" />,
            dedupeKey: 'github-conn-ok',
          }
        );
        void checkLatestRelease(false);
      } else {
        void notify.error(
          report.error || 'Không thể kết nối tới GitHub Releases.',
          {
            title: 'Lỗi kết nối GitHub',
            dedupeKey: 'github-conn-err',
          }
        );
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
      notify.success('Đã sao chép liên kết tải tệp APK vào bộ nhớ tạm.', {
        title: 'Đã sao chép link APK',
        icon: <IconCopy className="w-5 h-5" />,
        dedupeKey: 'copy-apk-link',
      });
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      void notify.error('Không thể truy cập bộ nhớ tạm trên thiết bị này.', {
        title: 'Sao chép thất bại',
        dedupeKey: 'clipboard-err',
      });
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

  const releaseEntries = useMemo(
    () => sortReleasesNewestFirst(buildReleaseEntriesFromLatest(releaseInfo)),
    [releaseInfo]
  );
  const {
    visible: visibleReleaseEntries,
    hasMore: hasMoreReleases,
    hiddenCount: hiddenReleaseCount,
    totalCount: totalReleaseCount,
  } = useMemo(
    () => getVisibleReleases(releaseEntries, showAllReleases, MAX_VISIBLE_RELEASES),
    [releaseEntries, showAllReleases]
  );
  const newestEligibleReleaseId = useMemo(
    () => findNewestEligibleReleaseId(releaseEntries, installedVersion),
    [releaseEntries, installedVersion]
  );
  const latestEntryRef = useMemo(
    () =>
      releaseEntries.find((entry) => entry.isLatestAsset) ||
      releaseEntries[0] ||
      null,
    [releaseEntries]
  );
  const parsedNotesByKey = useMemo(() => {
    const map = new Map<string, ReturnType<typeof parseRealReleaseNotes>>();
    for (const entry of releaseEntries) {
      const key = getCanonicalReleaseId(entry);
      map.set(
        key,
        parseRealReleaseNotes({
          releaseName: entry.releaseName,
          releaseNotes: entry.isLatestAsset ? releaseInfo?.releaseNotes : null,
          tagName: entry.tagName,
          versionName: entry.versionName,
          versionCode: entry.versionCode,
        })
      );
    }
    return map;
  }, [releaseEntries, releaseInfo?.releaseNotes]);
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
  const officialLatestReleaseId = useMemo(() => {
    if (!releaseInfo || releaseEntries.length === 0) return null;
    const official = releaseEntries.filter((entry) => !entry.prerelease);
    if (official.length === 0) return null;
    const matched =
      official.find(
        (entry) =>
          Boolean(releaseInfo.tagName) &&
          entry.tagName?.toLowerCase() === releaseInfo.tagName.toLowerCase()
      ) || official[0];
    return getCanonicalReleaseId(matched);
  }, [releaseInfo, releaseEntries]);
  const latestBadge =
    latestEntryRef && releaseInfo
      ? releaseBadgeStore.resolveBadge(
          latestEntryRef,
          installedVersion,
          newestEligibleReleaseId
        )
      : null;
  const showReloadLatestBadge = Boolean(
    releaseInfo &&
      officialLatestReleaseId &&
      latestBadge &&
      latestBadge.releaseId === officialLatestReleaseId &&
      (latestBadge.state === 'viewed' || latestBadge.state === 'idle') &&
      syncErrorCode !== 'NO_RELEASE_FOUND' &&
      syncErrorCode !== 'NO_APK_ASSET'
  );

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
      {/* A. Header / Tiêu đề trang Cài đặt */}
      <div className="flex items-center justify-between gap-3 bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-[#008080] shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
              Cài đặt
            </h1>
            <p className="text-xs text-slate-500 truncate">
              {isAndroidApk
                ? 'Quản lý phiên bản APK & đồng bộ GitHub Releases'
                : 'Cập nhật ứng dụng WebAPK và PWA, APK & GitHub Releases'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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

      {/* A2. Thẻ Cập nhật ứng dụng WebAPK và PWA (chỉ hiển thị trên Web / PWA, ẩn hoàn toàn trên Android APK) */}
      {!isAndroidApk && <WebAppUpdateCard />}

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

      {/* E. Mục Tải lại (Complete, Compact, Mobile-First 8-state Reload Surface) */}
      <div
        data-redownload-release-id={latestBadge?.releaseId || 'none'}
        data-redownload-state={
          latestBadge?.state ||
          (syncError ? 'error' : isCheckingRelease ? 'downloading' : 'idle')
        }
        className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1C1C1E] p-4 shadow-sm space-y-3.5 max-w-full overflow-hidden"
      >
        {/* App Identity + GitHub Connection Status */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark
              size={40}
              label="E-SMART POS"
              className="w-10 h-10 rounded-xl shadow-sm shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[13px] sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                  E-SMART POS
                </span>
                {latestBadge?.state === 'new' ? (
                  <ReleaseStatusIcon
                    key={`reload-new-${latestBadge.releaseId}`}
                    state="new"
                    sizeClass="w-[24px] h-[24px]"
                    compact
                  />
                ) : showReloadLatestBadge ? (
                  <ReleaseLatestBadge
                    key={`reload-latest-${officialLatestReleaseId}`}
                    compact
                  />
                ) : null}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {syncError ? (
                  <>
                    <WifiOff className="w-3 h-3 text-red-500 shrink-0" />
                    <span className="text-red-600 dark:text-red-400 truncate">
                      {syncErrorCode === 'NO_RELEASE_FOUND' ||
                      syncErrorCode === 'NO_APK_ASSET'
                        ? getSyncErrorTitle(syncErrorCode, syncError)
                        : 'Không có kết nối GitHub'}
                    </span>
                  </>
                ) : (
                  <>
                    <Wifi className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="truncate font-mono">
                      itmyduc/E-SMART-POS
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Live Update Status Indicator */}
          <div className="shrink-0 text-right">
            {(() => {
              const isOfflineError =
                Boolean(syncError) &&
                syncErrorCode !== 'NO_RELEASE_FOUND' &&
                syncErrorCode !== 'NO_APK_ASSET';
              const noNewRelease =
                syncErrorCode === 'NO_RELEASE_FOUND' ||
                syncErrorCode === 'NO_APK_ASSET' ||
                (!isCheckingRelease && !syncError && !releaseInfo);

              if (isCheckingRelease) {
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008080] dark:text-[#5EEAD4]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang kiểm tra</span>
                  </span>
                );
              }
              if (isDownloading) {
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008080] dark:text-[#5EEAD4] tabular-nums">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang tải {downloadProgress.percent}%</span>
                  </span>
                );
              }
              if (latestBadge?.state === 'success') {
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Thành công</span>
                  </span>
                );
              }
              if (latestBadge?.state === 'error') {
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Thất bại</span>
                  </span>
                );
              }
              if (isOfflineError) {
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Mất kết nối</span>
                  </span>
                );
              }
              if (noNewRelease) {
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <Info className="w-3.5 h-3.5" />
                    <span>Không có bản mới</span>
                  </span>
                );
              }
              if (comparisonStatus === 'update-available') {
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008080] dark:text-[#5EEAD4]">
                    <CloudDownload className="w-3.5 h-3.5" />
                    <span>Có bản mới</span>
                  </span>
                );
              }
              return (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  <span>Đang sử dụng</span>
                </span>
              );
            })()}
          </div>
        </div>

        {/* Version & Package Facts (clean 2x2 hairline grid) */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-3 border-t border-slate-100 dark:border-white/[0.06] text-[11.5px]">
          <div className="min-w-0">
            <span className="text-slate-400 dark:text-slate-500 block">
              Hiện tại
            </span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums truncate block">
              v{installedVersion.versionName}
            </span>
          </div>
          <div className="min-w-0">
            <span className="text-slate-400 dark:text-slate-500 block">
              Mới nhất
            </span>
            <span className="font-mono font-semibold text-[#008080] dark:text-[#5EEAD4] tabular-nums truncate block">
              {releaseInfo?.tagName || '—'}
            </span>
          </div>
          <div className="min-w-0">
            <span className="text-slate-400 dark:text-slate-500 block">
              Dung lượng APK
            </span>
            <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular-nums truncate block">
              {apkAsset ? formatBytesCompact(apkAsset.size) : '—'}
            </span>
          </div>
          <div className="min-w-0">
            <span className="text-slate-400 dark:text-slate-500 block">
              Ngày phát hành
            </span>
            <span className="font-medium text-slate-700 dark:text-slate-200 tabular-nums truncate block">
              {releaseInfo?.publishedAt
                ? formatReleaseDateVi(releaseInfo.publishedAt)
                : '—'}
            </span>
          </div>
        </div>

        {/* Compact Inline Progress Bar while actively downloading */}
        {isDownloading && (
          <div className="space-y-1">
            <div className="w-full h-2 rounded-full bg-slate-200/80 dark:bg-white/[0.12] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#008080] transition-[width] duration-200 relative overflow-hidden"
                style={{ width: `${Math.max(4, downloadProgress.percent)}%` }}
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent apk-shimmer"
                />
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {formatBytesCompact(downloadProgress.loadedBytes)}
                {downloadProgress.totalBytes > 0
                  ? ` / ${formatBytesCompact(downloadProgress.totalBytes)}`
                  : ''}
              </span>
              <span className="font-bold text-[#008080] dark:text-[#5EEAD4]">
                {downloadProgress.percent}%
              </span>
            </div>
          </div>
        )}

        {/* Error message feedback when download failed */}
        {latestBadge?.state === 'error' && latestBadge.errorMessage && (
          <div className="rounded-xl bg-red-50/90 dark:bg-red-950/35 border border-red-200/70 dark:border-red-900/50 px-3 py-2 text-[11px] text-red-800 dark:text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <span className="leading-snug break-words">{latestBadge.errorMessage}</span>
          </div>
        )}

        {/* Action Buttons (icon + concise label, mobile-friendly) */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => void checkLatestRelease(true)}
            disabled={isCheckingRelease || isDownloading}
            className="flex-1 min-w-[116px] min-h-[42px] px-3 rounded-xl border border-slate-200/90 dark:border-white/[0.12] bg-slate-50/90 dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/[0.12] text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.97] transition-all whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4] ${isCheckingRelease ? 'animate-spin' : ''}`}
            />
            <span>{isCheckingRelease ? 'Đang kiểm tra' : 'Kiểm tra'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (latestBadge?.releaseId) {
                releaseBadgeStore.markViewed(latestBadge.releaseId);
              }
              void handleDownloadReleaseApk();
            }}
            disabled={!apkAsset || isCheckingRelease || isDownloading}
            className={`flex-1 min-w-[116px] min-h-[42px] px-3 rounded-xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 active:scale-[0.97] transition-all whitespace-nowrap ${
              latestBadge?.state === 'error'
                ? 'bg-red-600 hover:bg-red-700'
                : latestBadge?.state === 'success'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-[#008080] hover:bg-[#006a6a]'
            }`}
          >
            {isDownloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : latestBadge?.state === 'error' ? (
              <RotateCcw className="w-3.5 h-3.5" />
            ) : latestBadge?.state === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              {isDownloading
                ? `${downloadProgress.percent}%`
                : latestBadge?.state === 'error'
                  ? 'Tải lại'
                  : latestBadge?.state === 'success'
                    ? 'Đã tải'
                    : 'Tải APK'}
            </span>
          </button>

          {downloadedApkFile && bridge?.installDownloadedApk && (
            <button
              type="button"
              onClick={() => {
                setInstallNotice(null);
                setActiveApkModal('install');
              }}
              className="w-full sm:w-auto sm:flex-1 min-w-[116px] min-h-[42px] px-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 border border-teal-200 dark:border-teal-800 text-[#007070] dark:text-[#5EEAD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.97] transition-all whitespace-nowrap"
            >
              <PackageCheck className="w-4 h-4" />
              <span>Cài đặt</span>
            </button>
          )}
        </div>
      </div>

      {/* F. Thông tin kết nối GitHub (GitHub Connection Compact Card) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Github className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">
                Thông tin kết nối GitHub
              </h3>
              <p className="text-[11px] text-slate-500 font-mono truncate">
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
          <div className="flex items-center justify-between gap-2">
            <span className="shrink-0">Repository chính thức:</span>
            <span className="font-mono font-semibold text-slate-900 truncate">itmyduc/E-SMART-POS</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="shrink-0">Chế độ phân phối:</span>
            <span className="font-medium text-teal-700 text-right">GitHub Releases Assets</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="shrink-0">Xác thực máy chủ:</span>
            <span className="font-medium text-emerald-700 text-right">Server Proxy Secret (An toàn)</span>
          </div>
        </div>

        {connectionStatus && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5 font-mono">
            <div className="text-slate-700 font-semibold font-sans">Trạng thái chẩn đoán gần nhất:</div>
            <div className="text-slate-500 break-words">
              {connectionStatus.ok ? 'Kết nối thành công' : connectionStatus.error || 'Lỗi kết nối'}
              {connectionStatus.latestTag ? ` · v${connectionStatus.latestTag}` : ''}
            </div>
          </div>
        )}
      </div>

      {/* G. Lịch sử phiên bản (Tối đa 4 dòng gọn · ẩn ghi chú dài · nhấn mở chi tiết) */}
      <section
        aria-label="Lịch sử phiên bản"
        data-version-history-section="true"
        data-version-history-total={totalReleaseCount}
        data-version-history-visible={visibleReleaseEntries.length}
        data-version-history-show-all={showAllReleases ? 'true' : 'false'}
        className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1C1C1E] shadow-sm overflow-hidden max-w-full"
      >
        {/* Compact Header */}
        <div className="px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.06]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-[#008080] dark:text-[#5EEAD4] flex items-center justify-center shrink-0">
              <History className="w-4 h-4" strokeWidth={2.2} />
            </span>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <h3 className="text-[13.5px] sm:text-sm font-bold text-slate-900 dark:text-white truncate whitespace-nowrap">
                Lịch sử phiên bản
              </h3>
              {totalReleaseCount > 0 && (
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums shrink-0 whitespace-nowrap">
                  ({visibleReleaseEntries.length}/{totalReleaseCount})
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void checkLatestRelease(true)}
            disabled={isCheckingRelease || isDownloading}
            aria-label="Làm mới lịch sử phiên bản"
            title="Làm mới lịch sử phiên bản"
            className="w-8 h-8 rounded-lg bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-slate-600 dark:text-slate-300 inline-flex items-center justify-center shrink-0 disabled:opacity-50 active:scale-90 transition-all"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isCheckingRelease ? 'animate-spin text-[#008080] dark:text-[#5EEAD4]' : ''}`}
            />
          </button>
        </div>

        {/* Version Rows (max 4 visible by default, strictly 1 horizontal line per version) */}
        <div className="max-w-full overflow-hidden">
          {isCheckingRelease && totalReleaseCount === 0 ? (
            <div className="px-4 py-6 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#008080] dark:text-[#5EEAD4] shrink-0" />
              <span>Đang tải lịch sử phiên bản...</span>
            </div>
          ) : syncError && totalReleaseCount === 0 ? (
            <div className="px-3.5 sm:px-4 py-3.5 flex items-center justify-between gap-2.5 bg-red-50/70 dark:bg-red-950/25 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-red-800 dark:text-red-200">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span className="font-medium truncate">
                  {getSyncErrorTitle(syncErrorCode, syncError)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void checkLatestRelease(true)}
                className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-white/[0.08] border border-red-200 dark:border-red-800/80 text-red-700 dark:text-red-200 text-[11px] font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-all"
              >
                Thử lại
              </button>
            </div>
          ) : totalReleaseCount === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Chưa có bản phát hành nào trên GitHub Releases.
            </div>
          ) : (
            <>
              {syncError && isUsingCachedFallback && (
                <div className="px-3.5 sm:px-4 py-1.5 bg-amber-50/85 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/50 flex items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="truncate">
                      {getSyncErrorTitle(syncErrorCode, syncError)} · Bản lưu
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void checkLatestRelease(true)}
                    disabled={isCheckingRelease}
                    className="font-semibold text-amber-800 dark:text-amber-200 hover:underline whitespace-nowrap shrink-0"
                  >
                    Thử lại
                  </button>
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {visibleReleaseEntries.map((entry) => {
                  const canonicalKey = getCanonicalReleaseId(entry);
                  const badge = releaseBadgeStore.resolveBadge(
                    entry,
                    installedVersion,
                    newestEligibleReleaseId
                  );
                  const isExpanded = expandedReleaseIds.has(badge.releaseId);
                  const isLatestRow = Boolean(entry.isLatestAsset);
                  const isOfficialLatestRow =
                    Boolean(officialLatestReleaseId) &&
                    canonicalKey === officialLatestReleaseId;
                  const rowIsDownloading =
                    isLatestRow && badge.state === 'downloading';
                  const rowIsSuccess =
                    isLatestRow && badge.state === 'success';
                  const rowIsError = isLatestRow && badge.state === 'error';
                  const isOlderRow =
                    !isOfficialLatestRow && !badge.isNewerThanInstalled;

                  const dt = entry.publishedAt ? new Date(entry.publishedAt) : null;
                  const hasValidDate = Boolean(dt && !Number.isNaN(dt.getTime()));
                  const dateCompact = hasValidDate
                    ? `${String(dt!.getDate()).padStart(2, '0')}/${String(dt!.getMonth() + 1).padStart(2, '0')}/${String(dt!.getFullYear()).slice(-2)}`
                    : '';
                  const dateFull = hasValidDate
                    ? dt!.toLocaleDateString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })
                    : '';
                  const sizeLabel = entry.apkSize
                    ? formatBytesCompact(entry.apkSize)
                    : null;

                  const parsedNotes = parsedNotesByKey.get(canonicalKey) || {
                    title: null,
                    features: [],
                    improvements: [],
                    fixes: [],
                    other: [],
                    hasAnyNotes: false,
                  };

                  return (
                    <article
                      key={badge.releaseId}
                      data-history-release-id={badge.releaseId}
                      data-history-state={badge.state}
                      className={
                        badge.state === 'new'
                          ? 'bg-orange-50/45 dark:bg-orange-950/15'
                          : isOfficialLatestRow
                            ? 'bg-emerald-50/35 dark:bg-emerald-950/15'
                            : 'bg-transparent'
                      }
                    >
                      {/* Strictly Single Horizontal Line: Icon + Version + Date + Status/NEW/LATEST + Chevron */}
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleReleaseExpanded(badge.releaseId)}
                        className={`w-full min-h-[48px] px-3 min-[360px]:px-3.5 sm:px-4 py-2 flex items-center flex-nowrap gap-2 sm:gap-2.5 text-left overflow-hidden touch-manipulation select-none transition-colors active:bg-slate-100/80 dark:active:bg-white/[0.06] ${
                          isExpanded
                            ? 'bg-slate-50/90 dark:bg-white/[0.04]'
                            : 'hover:bg-slate-50/75 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        {/* Version Icon */}
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors duration-200 ${
                            badge.state === 'new'
                              ? 'bg-orange-500/12 dark:bg-orange-400/16 text-orange-600 dark:text-orange-400'
                              : isOfficialLatestRow
                                ? 'bg-emerald-500/12 dark:bg-emerald-400/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-slate-100 dark:bg-white/[0.06] text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          <Tag className="w-3.5 h-3.5" strokeWidth={2.2} />
                        </span>

                        {/* Version Number + Release Date (single horizontal line, never wraps) */}
                        <div className="flex-1 min-w-0 flex items-center flex-nowrap gap-1.5 sm:gap-2 overflow-hidden">
                          <span
                            title={entry.tagName || ''}
                            className={`font-mono text-[13px] tabular-nums truncate whitespace-nowrap ${
                              isOlderRow
                                ? 'font-semibold text-slate-700 dark:text-slate-300'
                                : 'font-bold text-slate-900 dark:text-white'
                            }`}
                          >
                            {entry.tagName}
                          </span>
                          {hasValidDate && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600 shrink-0"
                              >
                                ·
                              </span>
                              <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                                <span className="sm:hidden">{dateCompact}</span>
                                <span className="hidden sm:inline">{dateFull}</span>
                              </span>
                            </>
                          )}
                        </div>

                        {/* Mutually-exclusive NEW / LATEST / live download badge (aligned right before chevron) */}
                        <div className="flex items-center flex-nowrap gap-1.5 shrink-0">
                          {badge.state === 'new' ? (
                            <ReleaseStatusIcon
                              key={`new-${badge.releaseId}`}
                              state="new"
                              sizeClass="w-[26px] h-[26px] sm:w-7 sm:h-7"
                              compact
                            />
                          ) : rowIsDownloading ? (
                            <ReleaseStatusIcon
                              key={`dl-${badge.releaseId}`}
                              state="downloading"
                              sizeClass="w-6 h-6"
                            />
                          ) : rowIsSuccess ? (
                            <ReleaseStatusIcon
                              key={`ok-${badge.releaseId}`}
                              state="success"
                              sizeClass="w-6 h-6"
                            />
                          ) : rowIsError ? (
                            <ReleaseStatusIcon
                              key={`err-${badge.releaseId}`}
                              state="error"
                              sizeClass="w-6 h-6"
                            />
                          ) : isOfficialLatestRow ? (
                            <ReleaseLatestBadge
                              key={`latest-${badge.releaseId}`}
                              compact
                            />
                          ) : null}

                          <IconChevronDown
                            className={`w-4 h-4 text-slate-400 dark:text-slate-500 transition-transform duration-200 shrink-0 ${
                              isExpanded
                                ? 'rotate-180 text-[#008080] dark:text-[#5EEAD4]'
                                : ''
                            }`}
                          />
                        </div>
                      </button>

                      {/* Expanded Full Release Notes Accordion */}
                      <div
                        className="apk-accordion"
                        data-open={isExpanded ? 'true' : 'false'}
                        aria-hidden={!isExpanded}
                      >
                        <div className="apk-accordion-inner">
                          {isExpanded && (
                            <div className="px-3.5 sm:px-4 pb-3.5 pt-2.5 bg-slate-50/85 dark:bg-white/[0.03] border-t border-slate-100 dark:border-white/[0.06] text-xs space-y-3">
                              {/* Header title + meta */}
                              <div className="space-y-1">
                                {(parsedNotes.title ||
                                  (entry.releaseName &&
                                    entry.releaseName !== entry.tagName)) && (
                                  <div className="font-semibold text-[12.5px] text-slate-900 dark:text-white leading-snug break-words">
                                    {parsedNotes.title || entry.releaseName}
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  <span>{formatReleaseDateVi(entry.publishedAt)}</span>
                                  {entry.versionCode ? (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono">
                                        Build {entry.versionCode}
                                      </span>
                                    </>
                                  ) : null}
                                  {sizeLabel && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono">{sizeLabel}</span>
                                    </>
                                  )}
                                  {entry.prerelease && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-medium text-amber-700 dark:text-amber-300">
                                        Pre-release
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Categorized Release Notes */}
                              {parsedNotes.hasAnyNotes ? (
                                <div className="space-y-2.5">
                                  {parsedNotes.features.length > 0 && (
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#008080] dark:text-[#5EEAD4]">
                                        <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                                        <span>Tính năng mới</span>
                                      </div>
                                      <ul className="space-y-1 pl-4 sm:pl-5 list-disc text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300 break-words">
                                        {parsedNotes.features.map((line, idx) => (
                                          <li key={`feat-${idx}`}>{line}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {parsedNotes.improvements.length > 0 && (
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-600 dark:text-blue-400">
                                        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                                        <span>Cải thiện hiệu suất &amp; bảo mật</span>
                                      </div>
                                      <ul className="space-y-1 pl-4 sm:pl-5 list-disc text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300 break-words">
                                        {parsedNotes.improvements.map((line, idx) => (
                                          <li key={`imp-${idx}`}>{line}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {parsedNotes.fixes.length > 0 && (
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                                        <span>Các lỗi đã sửa</span>
                                      </div>
                                      <ul className="space-y-1 pl-4 sm:pl-5 list-disc text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300 break-words">
                                        {parsedNotes.fixes.map((line, idx) => (
                                          <li key={`fix-${idx}`}>{line}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {parsedNotes.other.length > 0 && (
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                        <Info className="w-3.5 h-3.5 shrink-0" />
                                        <span>Nội dung thay đổi</span>
                                      </div>
                                      <ul className="space-y-1 pl-4 sm:pl-5 list-disc text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300 break-words">
                                        {parsedNotes.other.map((line, idx) => (
                                          <li key={`oth-${idx}`}>{line}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                                  Chưa có ghi chú chi tiết cho bản phát hành này.
                                </p>
                              )}

                              {/* Actions: Download + explicit Close/Collapse */}
                              <div className="pt-2 border-t border-slate-200/60 dark:border-white/[0.06] flex items-center justify-between gap-2">
                                {isLatestRow && apkAsset ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleDownloadReleaseApk()}
                                    disabled={isDownloading}
                                    className="min-h-[36px] px-3.5 rounded-xl bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap active:scale-95 transition-all"
                                  >
                                    {isDownloading ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : rowIsError ? (
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {isDownloading
                                        ? 'Đang tải...'
                                        : rowIsError
                                          ? 'Tải lại APK'
                                          : 'Tải APK'}
                                    </span>
                                  </button>
                                ) : entry.directAssetUrl ? (
                                  <a
                                    href={entry.directAssetUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.06] hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap active:scale-95 transition-all"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4]" />
                                    <span>Tải APK</span>
                                  </a>
                                ) : (
                                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                    Không có APK
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => toggleReleaseExpanded(badge.releaseId)}
                                  className="min-h-[36px] px-3 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] inline-flex items-center gap-1 whitespace-nowrap active:scale-95 transition-all"
                                >
                                  <span>Thu gọn</span>
                                  <IconChevronDown className="w-3.5 h-3.5 rotate-180" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Compact "Xem tất cả / Thu gọn" bar when > 4 releases */}
              {hasMoreReleases && (
                <button
                  type="button"
                  onClick={() => setShowAllReleases((prev) => !prev)}
                  aria-expanded={showAllReleases}
                  className="w-full min-h-[44px] px-4 border-t border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.02] hover:bg-teal-50/60 dark:hover:bg-teal-950/30 text-[#008080] dark:text-[#5EEAD4] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors active:scale-[0.99] touch-manipulation"
                >
                  <span>
                    {showAllReleases
                      ? 'Thu gọn (4 bản mới nhất)'
                      : `Xem tất cả (${totalReleaseCount} phiên bản · còn ${hiddenReleaseCount})`}
                  </span>
                  <IconChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      showAllReleases ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              )}
            </>
          )}
        </div>
      </section>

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
