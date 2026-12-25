import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCheck,
  CheckCircle2,
  Clock,
  CloudDownload,
  ExternalLink,
  Github,
  HardDriveDownload,
  Loader2,
  Package,
  Shield,
  ShieldCheck,
  Smartphone,
  XCircle,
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
  const downloadAbortRef = useRef<AbortController | null>(null);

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
      downloadAbortRef.current?.abort();
    };
  }, [checkLatestRelease]);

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

  const handleDownloadReleaseApk = async () => {
    if (!releaseInfo?.apkAsset || downloadProgress.phase === 'downloading') {
      return;
    }

    setInstallNotice(null);
    setDownloadedApkFile(null);

    const controller = new AbortController();
    downloadAbortRef.current = controller;

    try {
      const result = await downloadReleaseApkWithProgress({
        release: releaseInfo,
        onProgress: (p) => setDownloadProgress(p),
        abortController: controller,
      });

      if (result.mode === 'android-native' && result.savedFileName) {
        setDownloadedApkFile(result.savedFileName);
        if (bridge?.canRequestPackageInstalls) {
          setCanInstallPackages(bridge.canRequestPackageInstalls());
        }
      }
    } catch {
      // Progress error/cancel state already propagated via onProgress
    } finally {
      downloadAbortRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    downloadAbortRef.current?.abort();
    bridge?.cancelApkDownload?.();
  };

  const handleConfirmInstallDownloadedApk = () => {
    if (!downloadedApkFile || !bridge?.installDownloadedApk) return;
    if (bridge.canRequestPackageInstalls && !bridge.canRequestPackageInstalls()) {
      setCanInstallPackages(false);
      setInstallNotice(
        'Thiết bị chưa cấp quyền "Cài đặt ứng dụng không xác định" cho E-SMART POS. Hãy bật quyền này rồi nhấn xác nhận lại.'
      );
      bridge.openInstallUnknownAppsSettings?.();
      return;
    }
    const res = bridge.installDownloadedApk(downloadedApkFile);
    if (res === 'NEED_PERMISSION' || res === 'INSTALL_PERMISSION_REQUIRED') {
      setCanInstallPackages(false);
      setInstallNotice(
        'Đang mở Cài đặt Android để cấp quyền cài đặt APK. Sau khi bật, quay lại và nhấn "Xác nhận cài đặt bản cập nhật".'
      );
    } else if (res.startsWith('ERR:')) {
      setInstallNotice(res.slice(4) || 'Không thể mở trình cài đặt APK.');
    } else {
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

        {/* D. Nút cập nhật APK (APK Download Button & Progress) */}
        <div className="space-y-3 pt-2">
          {downloadProgress.phase !== 'idle' && (
            <div
              className={`rounded-xl border p-3.5 text-xs space-y-2.5 ${
                downloadProgress.phase === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : downloadProgress.phase === 'completed'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : 'border-teal-200 bg-teal-50 text-teal-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {downloadProgress.message ||
                    (isDownloading ? 'Đang tải tệp APK từ GitHub Releases...' : 'Đã hoàn tất tải xuống')}
                </span>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span>
                    {formatBytesCompact(downloadProgress.loadedBytes)}
                    {downloadProgress.totalBytes > 0
                      ? ` / ${formatBytesCompact(downloadProgress.totalBytes)}`
                      : ''}
                  </span>
                  {isDownloading && (
                    <span className="font-bold text-[#008080]">
                      {downloadProgress.percent}%
                    </span>
                  )}
                </div>
              </div>

              {(isDownloading || downloadProgress.phase === 'completed') && (
                <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      downloadProgress.phase === 'completed' ? 'bg-emerald-600' : 'bg-[#008080]'
                    }`}
                    style={{ width: `${downloadProgress.percent}%` }}
                  />
                </div>
              )}

              {isDownloading && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
                  >
                    <XCircle className="w-3.5 h-3.5 text-slate-500" />
                    <span>Hủy tải</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Native Android Install Confirmation Prompt */}
          {downloadedApkFile && bridge?.installDownloadedApk && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/90 p-4 space-y-3 text-xs text-teal-950">
              <div className="flex items-start gap-2.5">
                <IconShield className="w-4 h-4 text-[#008080] mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold">
                    Đã tải thành công: {downloadedApkFile}
                  </div>
                  <p className="text-teal-900/85 mt-0.5">
                    Nhấn nút bên dưới để mở trình cài đặt APK trên Android. Dữ liệu hóa đơn và cấu hình được giữ nguyên vẹn.
                  </p>
                </div>
              </div>

              {canInstallPackages === false && (
                <button
                  type="button"
                  onClick={handleOpenInstallPermissionSettings}
                  className="w-full min-h-[40px] rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 font-semibold flex items-center justify-center gap-2 px-3"
                >
                  <IconWarning className="w-4 h-4 text-amber-700" />
                  <span>Cấp quyền "Cài đặt ứng dụng không xác định" trong Cài đặt</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleConfirmInstallDownloadedApk}
                className="w-full min-h-[44px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white font-semibold flex items-center justify-center gap-2 px-4 shadow-sm"
              >
                <IconCheck className="w-4 h-4" />
                <span>Xác nhận cài đặt bản cập nhật</span>
              </button>

              {installNotice && (
                <p className="text-[11px] text-teal-900 leading-relaxed">{installNotice}</p>
              )}
            </div>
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

      {/* E. Lịch sử cập nhật (Update History Card List) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-50 flex items-center justify-center text-[#008080]">
            <Package className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            Lịch sử phiên bản &amp; Tải lại
          </h3>
        </div>

        <div className="space-y-2.5">
          {releaseInfo ? (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 font-mono">
                    {releaseInfo.tagName}
                  </span>
                  <StatusTooltipBadge
                    icon={BadgeCheck}
                    tooltip="Phiên bản mới nhất"
                    tone="green"
                    size={18}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl"
                  />
                </div>
                <div className="text-slate-500 text-[11px]">
                  Phát hành: {formatReleaseDateVi(releaseInfo.publishedAt)} · {apkAsset ? formatBytesCompact(apkAsset.size) : ''}
                </div>
              </div>

              {shareableApkUrl && (
                <a
                  href={shareableApkUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Tải lại trực tiếp từ GitHub"
                  className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-[#008080] shrink-0 shadow-sm"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-500 py-2 text-center">
              Chưa có dữ liệu lịch sử Release. Nhấn nút làm mới ở phía trên để tải.
            </div>
          )}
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
    </div>
  );
};
