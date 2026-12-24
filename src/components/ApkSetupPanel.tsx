import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconClose,
  IconCopy,
  IconDevice,
  IconDownload,
  IconError,
  IconFileCode,
  IconLoading,
  IconPrinter,
  IconRefresh,
  IconShare,
  IconShield,
  IconStorage,
  IconSuccess,
  IconTile,
  IconWarning,
} from './AppIcons';
import { DriverProfile, PaperWidth } from '../types/receipt';
import {
  CURRENT_APP_BUILD_NUMBER,
  CURRENT_APP_VERSION_NAME,
} from '../data/changelog';
import { usePWAInstall } from '../hooks/usePWAInstall';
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
  getConfiguredBackendBaseUrl,
  getInstalledAppVersion,
  getSavedBackendApiBaseUrl,
  getShareableApkDownloadUrl,
  isRunningInNativeShell,
  saveBackendApiBaseUrl,
} from '../utils/githubReleases';
import { getAndroidBridge } from '../utils/thermalPrinter';
import { DEFAULT_IMAGES_FOLDER_LABEL } from '../utils/storagePaths';
import { useWebApkUpdater } from '../utils/webApkUpdater';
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

export const ApkSetupPanel: React.FC<ApkSetupPanelProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const webApk = useWebApkUpdater();
  const [copiedLink, setCopiedLink] = useState(false);
  const [showBuildScript, setShowBuildScript] = useState(false);
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);
  const [pkgAppName, setPkgAppName] = useState('E-SMART POS');
  const [pkgAppId, setPkgAppId] = useState('com.esmartpos.app');
  const [pkgVersionName, setPkgVersionName] = useState(CURRENT_APP_VERSION_NAME);
  const [pkgVersionCode, setPkgVersionCode] = useState(
    String(CURRENT_APP_BUILD_NUMBER)
  );
  const [pkgAlias, setPkgAlias] = useState('E-SMART-POS');
  const [pkgError, setPkgError] = useState<string | null>(null);

  const bridge = getAndroidBridge();
  const [installedVersion] = useState(() => getInstalledAppVersion());
  const [storageGranted, setStorageGranted] = useState<boolean | null>(() =>
    bridge?.hasStoragePermission ? bridge.hasStoragePermission() : null
  );
  const [canInstallPackages, setCanInstallPackages] = useState<boolean | null>(
    () => (bridge?.canRequestPackageInstalls ? bridge.canRequestPackageInstalls() : null)
  );

  // GitHub Releases sync state (pre-populated from persistent cache when available)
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

  // Optional HTTPS backend URL input (needed on standalone APK if not baked in at build time)
  const [backendUrlInput, setBackendUrlInput] = useState<string>(
    () => getSavedBackendApiBaseUrl() || getConfiguredBackendBaseUrl() || ''
  );
  const [backendUrlFeedback, setBackendUrlFeedback] = useState<string | null>(null);
  const [showBackendConfig, setShowBackendConfig] = useState(false);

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

  const handleSaveBackendApiUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const res = saveBackendApiBaseUrl(backendUrlInput);
    if (!res.ok) {
      setBackendUrlFeedback(res.error || 'URL máy chủ không hợp lệ.');
      return;
    }
    setBackendUrlInput(res.origin || '');
    setBackendUrlFeedback(
      res.origin
        ? `Đã lưu máy chủ API: ${res.origin}`
        : 'Đã xóa cấu hình máy chủ tùy chỉnh.'
    );
    setShowBackendConfig(false);
    void checkLatestRelease(true);
  };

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

  const handleRequestStorage = () => {
    if (!bridge?.requestStoragePermission) return;
    const grantedNow = bridge.requestStoragePermission();
    setStorageGranted(grantedNow);
    window.setTimeout(() => {
      if (bridge.hasStoragePermission) {
        setStorageGranted(bridge.hasStoragePermission());
      }
    }, 1200);
  };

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

  const sanitizedAppName =
    pkgAppName.trim().replace(/[^a-zA-Z0-9 ._-]+/g, '') || 'E-SMART POS';
  const sanitizedAppId = pkgAppId.trim() || 'com.esmartpos.app';
  const sanitizedVersionName =
    pkgVersionName.trim() || CURRENT_APP_VERSION_NAME;
  const sanitizedVersionCode = /^\d+$/.test(pkgVersionCode.trim())
    ? pkgVersionCode.trim()
    : String(CURRENT_APP_BUILD_NUMBER);
  const sanitizedAlias =
    pkgAlias.trim().replace(/[^a-zA-Z0-9._-]+/g, '') || 'E-SMART-POS';

  const releaseVersionLabel = releaseInfo
    ? `${releaseInfo.versionName}${
        releaseInfo.versionCode ? ` (Build ${releaseInfo.versionCode})` : ''
      }`
    : 'Chưa xác định';

  const outputFilePrefix =
    sanitizedAppName.replace(/\s+/g, '-').replace(/-+/g, '-') || 'E-SMART-POS';
  const releaseFileName = `${outputFilePrefix}-v${sanitizedVersionName}-b${sanitizedVersionCode}-release.apk`;

  const capacitorConfigSnippet = JSON.stringify(
    {
      appId: sanitizedAppId,
      appName: sanitizedAppName,
      webDir: 'dist',
      server: { androidScheme: 'https' },
      android: { allowMixedContent: true },
    },
    null,
    2
  );

  const validateReleaseInputs = (): boolean => {
    if (sanitizedAppId !== 'com.esmartpos.app') {
      setPkgError(
        'Application ID phải giữ cố định là com.esmartpos.app để cập nhật đè không mất dữ liệu.'
      );
      return false;
    }
    if (!/^\d+\.\d+(\.\d+)?$/.test(sanitizedVersionName)) {
      setPkgError('Version Name phải theo định dạng số phiên bản (VD: 2.5.6).');
      return false;
    }
    if (Number.parseInt(sanitizedVersionCode, 10) <= 16) {
      setPkgError('Version Code phải lớn hơn phiên bản trước đó (Build > 16).');
      return false;
    }
    setPkgError(null);
    return true;
  };

  const downloadTextAsFile = (content: string, fileName: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const downloadCapacitorFiles = () => {
    if (!validateReleaseInputs()) return;
    const script = `#!/usr/bin/env bash
set -euo pipefail
# Dong goi & ky so Release APK (v1/v2/v3) voi Keystore co dinh (${sanitizedAppId})
# Mat khau va Keystore duoc doc qua bien moi truong / GitHub Secrets, KHONG luu trong ma nguon.
# Tuyet doi KHONG tu tao Keystore moi thay the Keystore goc.

export APP_NAME="${sanitizedAppName}"
export APP_ID="${sanitizedAppId}"
export VERSION_NAME="${sanitizedVersionName}"
export VERSION_CODE="${sanitizedVersionCode}"
export SIGNING_MODE="secrets"
export KEY_ALIAS="${sanitizedAlias}"
export KEYSTORE_PATH="./android-upload.keystore"

bash ./scripts/build-and-sign-apk.sh
`;
    downloadTextAsFile(script, 'run-build-esmart-apk.sh');
  };

  const downloadKeystoreScript = () => {
    if (!validateReleaseInputs()) return;
    const script = `#!/usr/bin/env bash
set -euo pipefail
# Tao Android Keystore moi cho ${sanitizedAppName} (${sanitizedAppId})
# KHONG dua file .keystore hoac mat khau len GitHub!

if [ -f "./android-upload.keystore" ]; then
  echo "File ./android-upload.keystore da ton tai! Huy de tranh ghi de khoa ky cu."
  exit 1
fi

keytool -genkeypair -v \\
  -storetype PKCS12 \\
  -keystore ./android-upload.keystore \\
  -alias "${sanitizedAlias}" \\
  -keyalg RSA \\
  -keysize 2048 \\
  -validity 10000 \\
  -dname "CN=${sanitizedAppName}, OU=Mobile POS, O=${sanitizedAppName}, L=My Duc, ST=Ha Noi, C=VN"
`;
    downloadTextAsFile(script, 'create-esmart-keystore.sh');
  };

  const isDownloading = downloadProgress.phase === 'downloading';

  const isNativeApkShell = isRunningInNativeShell();
  const hasSavedBackendUrl = Boolean(getSavedBackendApiBaseUrl());

  const getSyncErrorTitle = (code: string | null, fallbackMsg: string): string => {
    switch (code) {
      case 'BACKEND_NOT_CONFIGURED':
        return 'Máy chủ chưa được cấu hình';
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
    <div className="space-y-4">
      {/* Section 1: Official GitHub Releases APK Sync & Direct Update */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <BrandMark
              size={44}
              label="E-SMART POS"
              className="w-11 h-11 rounded-xl shrink-0"
            />
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                Cập nhật APK từ GitHub Releases
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
                Tự động đồng bộ phiên bản và link tải APK chính thức từ Assets.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleTestGithubConnection()}
              disabled={isTestingConnection || isDownloading}
              title="Kiểm tra kết nối GitHub"
              className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-60 active:scale-95 transition-all"
            >
              <IconShield
                className={`w-3.5 h-3.5 text-[#008080] ${isTestingConnection ? 'animate-pulse' : ''}`}
              />
              <span className="hidden sm:inline">Kiểm tra kết nối GitHub</span>
              <span className="sm:hidden">Kết nối</span>
            </button>

            <button
              type="button"
              onClick={() => void checkLatestRelease(true)}
              disabled={isCheckingRelease || isDownloading}
              aria-label="Kiểm tra cập nhật"
              title="Đồng bộ lại GitHub Releases"
              className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#007070] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 active:scale-95 transition-all"
            >
              <IconRefresh
                className={`w-3.5 h-3.5 ${isCheckingRelease ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Đồng bộ</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Status Banner (Covers all 8 distinct GitHub sync & auth states) */}
          {isCheckingRelease ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 flex items-center gap-2.5 text-xs text-slate-700">
              <IconLoading className="w-4 h-4 text-[#008080] animate-spin shrink-0" />
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold text-slate-900">Đang kết nối GitHub...</div>
                <p className="text-slate-600">
                  Đang đồng bộ danh sách Release và kiểm tra quyền truy cập Repository qua máy chủ.
                </p>
              </div>
            </div>
          ) : syncError ? (
            <div className="rounded-xl border border-red-200 bg-red-50/85 px-3.5 py-3 space-y-2.5 text-xs text-red-900">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <IconError className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                  <div className="min-w-0 space-y-1 leading-relaxed">
                    <div className="font-semibold">
                      {getSyncErrorTitle(syncErrorCode, syncError)}
                    </div>
                    {getSyncErrorTitle(syncErrorCode, syncError) !== syncError && (
                      <p className="font-medium text-red-900/95">{syncError}</p>
                    )}
                    {syncGuidance && (
                      <p className="text-red-800/95">{syncGuidance}</p>
                    )}
                    {syncRateLimit &&
                      (syncRateLimit.remaining !== null || syncRateLimit.resetEpochMs !== null) && (
                        <p className="text-[11px] text-red-800/90 font-mono tabular-nums">
                          Hạn mức API: {syncRateLimit.remaining ?? '—'}/
                          {syncRateLimit.limit ?? '—'} lượt
                          {formatRateLimitResetLabel(syncRateLimit)
                            ? ` · Thử lại lúc ${formatRateLimitResetLabel(syncRateLimit)}`
                            : ''}
                        </p>
                      )}
                    {syncTokenConfigured === false &&
                      syncErrorCode !== 'BACKEND_NOT_CONFIGURED' && (
                        <p className="text-[11px] text-red-900/95 bg-white/75 border border-red-200/80 rounded-lg px-2.5 py-1.5">
                          Hướng dẫn: Thiết lập <code className="font-mono font-semibold">GITHUB_TOKEN</code> phía máy chủ (Fine-grained PAT chỉ cần quyền <span className="font-medium">Metadata: Read-only</span> &amp; <span className="font-medium">Contents: Read-only</span>) cùng <code className="font-mono font-semibold">GITHUB_REPO</code> / <code className="font-mono font-semibold">VITE_GITHUB_REPO</code>.
                        </p>
                      )}
                    {isUsingCachedFallback && releaseInfo && (
                      <p className="text-amber-900 bg-amber-100/70 border border-amber-200/80 rounded-lg px-2.5 py-1.5 mt-1">
                        Đang hiển thị bản phát hành đã lưu gần nhất ({releaseInfo.tagName}) từ lúc{' '}
                        {formatReleaseDateVi(releaseInfo.syncedAt)}.
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void checkLatestRelease(true)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white border border-red-200 text-[11px] font-semibold text-red-800 hover:bg-red-50 shrink-0"
                >
                  Thử lại đồng bộ
                </button>
              </div>
            </div>
          ) : comparisonStatus === 'missing-apk-asset' ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 flex items-start gap-2.5 text-xs text-amber-950">
              <IconWarning className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <div className="min-w-0 space-y-0.5 leading-relaxed">
                <div className="font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>Không tìm thấy APK</span>
                  <span className="text-[11px] font-medium text-emerald-800">
                    · Xác thực thành công ({releaseInfo?.tagName})
                  </span>
                </div>
                <p>
                  GitHub Release {releaseInfo?.tagName} chưa đính kèm tệp <code className="font-mono">.apk</code> hợp lệ trong mục Assets. Hãy chờ GitHub Actions hoàn tất đóng gói rồi thử lại.
                </p>
              </div>
            </div>
          ) : comparisonStatus === 'update-available' ? (
            <div className="rounded-xl border border-teal-200 bg-teal-50/90 px-3.5 py-3 flex items-start gap-2.5 text-xs text-teal-950">
              <IconSuccess className="w-4 h-4 text-[#008080] mt-0.5 shrink-0" />
              <div className="min-w-0 space-y-0.5 leading-relaxed">
                <div className="font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>Có phiên bản mới: {releaseVersionLabel}</span>
                  <span className="text-[11px] font-medium text-emerald-800">
                    · Xác thực thành công
                  </span>
                </div>
                <p>
                  Sẵn sàng tải trực tiếp từ GitHub Release Assets để cập nhật đè giữ nguyên dữ liệu.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-3 flex items-start gap-2.5 text-xs text-emerald-950">
              <IconSuccess className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
              <div className="min-w-0 space-y-0.5 leading-relaxed">
                <div className="font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>Xác thực thành công</span>
                  <span className="text-[11px] font-medium text-emerald-800">
                    · Phiên bản mới nhất (v{installedVersion.versionName} · Build {installedVersion.versionCode})
                  </span>
                </div>
                <p>
                  Khớp với bản phát hành chính thức {releaseInfo?.tagName} trên GitHub Releases.
                </p>
              </div>
            </div>
          )}

          {/* Optional HTTPS Backend Endpoint Configuration (shown automatically if unconfigured on APK or toggled by native APK user) */}
          {(syncErrorCode === 'BACKEND_NOT_CONFIGURED' ||
            (isNativeApkShell && (showBackendConfig || hasSavedBackendUrl))) && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">
                  Địa chỉ máy chủ đồng bộ API (HTTPS)
                </span>
                {syncErrorCode !== 'BACKEND_NOT_CONFIGURED' && (
                  <button
                    type="button"
                    onClick={() => setShowBackendConfig((prev) => !prev)}
                    className="text-[11px] font-medium text-[#007070] hover:underline"
                  >
                    {showBackendConfig ? 'Thu gọn' : 'Chỉnh sửa'}
                  </button>
                )}
              </div>

              {(syncErrorCode === 'BACKEND_NOT_CONFIGURED' || showBackendConfig) && (
                <form onSubmit={handleSaveBackendApiUrl} className="space-y-2">
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Nhập URL máy chủ HTTPS đang chạy API trung gian của E-SMART POS để ứng dụng APK đồng bộ GitHub Private Releases an toàn (không chứa token trong APK).
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={backendUrlInput}
                      onChange={(e) => {
                        setBackendUrlInput(e.target.value);
                        setBackendUrlFeedback(null);
                      }}
                      placeholder="https://your-esmart-pos-server.example.com"
                      className="flex-1 min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 font-mono focus:outline-none focus:border-[#008080]"
                    />
                    <button
                      type="submit"
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#007070] hover:bg-[#005e5e] text-white text-xs font-semibold shrink-0"
                    >
                      Lưu &amp; Đồng bộ
                    </button>
                  </div>
                  {backendUrlFeedback && (
                    <p className="text-[11px] text-slate-700">{backendUrlFeedback}</p>
                  )}
                </form>
              )}
            </div>
          )}

          {/* GitHub Connection Diagnostics Card */}
          {connectionStatus && (
            <div
              className={`rounded-xl border p-3.5 space-y-2 text-xs ${
                connectionStatus.ok
                  ? 'border-teal-200 bg-teal-50/50 text-slate-800'
                  : 'border-amber-200 bg-amber-50/60 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  {connectionStatus.ok ? (
                    <IconSuccess className="w-4 h-4 text-[#008080]" />
                  ) : (
                    <IconWarning className="w-4 h-4 text-amber-600" />
                  )}
                  <span>
                    {connectionStatus.ok
                      ? 'Kết nối GitHub API hoạt động bình thường'
                      : connectionStatus.error || 'Chưa đồng bộ được với GitHub API'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setConnectionStatus(null)}
                  aria-label="Đóng kiểm tra kết nối"
                  className="w-6 h-6 rounded-full hover:bg-black/5 flex items-center justify-center text-slate-500"
                >
                  <IconClose className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 border-t border-black/[0.06] text-[11px]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Repository:</span>
                  <span className="font-mono font-medium truncate">
                    {connectionStatus.repository || 'Chưa cấu hình'}
                    {connectionStatus.isPrivateRepo === true
                      ? ' (Private)'
                      : connectionStatus.isPrivateRepo === false
                        ? ' (Public)'
                        : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Xác thực máy chủ:</span>
                  <span className="font-medium text-right">
                    {connectionStatus.tokenConfigured
                      ? connectionStatus.tokenValid === true
                        ? 'Token hợp lệ'
                        : connectionStatus.tokenValid === false
                          ? 'Token lỗi / hết hạn'
                          : 'Đã cấu hình token'
                      : 'Chế độ công khai (không token)'}
                  </span>
                </div>
                {connectionStatus.rateLimit?.limit !== null &&
                  connectionStatus.rateLimit !== null && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Rate Limit còn lại:</span>
                      <span className="font-mono tabular-nums">
                        {connectionStatus.rateLimit.remaining ?? '—'}/
                        {connectionStatus.rateLimit.limit ?? '—'} lượt
                      </span>
                    </div>
                  )}
                {connectionStatus.rateLimit &&
                  formatRateLimitResetLabel(connectionStatus.rateLimit) && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Làm mới hạn mức:</span>
                      <span className="font-mono tabular-nums text-right">
                        {formatRateLimitResetLabel(connectionStatus.rateLimit)}
                      </span>
                    </div>
                  )}
                {connectionStatus.latestTag && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Release gần nhất:</span>
                    <span className="font-mono font-medium">
                      {connectionStatus.latestTag} ({connectionStatus.releaseCount} bản)
                    </span>
                  </div>
                )}
              </div>

              {connectionStatus.envVars && (
                <div className="pt-1.5 border-t border-black/[0.06] grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
                  <div className="flex justify-between sm:justify-start gap-1.5">
                    <span className="text-slate-500">GITHUB_REPO:</span>
                    <span className="font-mono font-medium text-slate-800">
                      {connectionStatus.envVars.GITHUB_REPO.valid
                        ? 'Đã nhận'
                        : connectionStatus.envVars.GITHUB_REPO.configured
                          ? 'Sai định dạng'
                          : 'Chưa nhận'}
                    </span>
                  </div>
                  <div className="flex justify-between sm:justify-start gap-1.5">
                    <span className="text-slate-500">VITE_GITHUB_REPO:</span>
                    <span className="font-mono font-medium text-slate-800">
                      {connectionStatus.envVars.VITE_GITHUB_REPO.valid
                        ? 'Đã nhận'
                        : connectionStatus.envVars.VITE_GITHUB_REPO.configured
                          ? 'Sai định dạng'
                          : 'Chưa nhận'}
                    </span>
                  </div>
                  <div className="flex justify-between sm:justify-start gap-1.5">
                    <span className="text-slate-500">GITHUB_TOKEN:</span>
                    <span className="font-mono font-medium text-slate-800">
                      {connectionStatus.envVars.GITHUB_TOKEN.configured
                        ? connectionStatus.envVars.GITHUB_TOKEN.valid === true
                          ? 'Đã nhận (hợp lệ)'
                          : connectionStatus.envVars.GITHUB_TOKEN.valid === false
                            ? 'Đã nhận (lỗi)'
                            : 'Đã nhận'
                        : 'Chưa nhận'}
                    </span>
                  </div>
                </div>
              )}

              {(!connectionStatus.tokenConfigured || connectionStatus.tokenValid === false) &&
                connectionStatus.tokenMessage && (
                  <p className="text-[11px] text-amber-950 bg-white/75 border border-amber-200/80 rounded-lg px-2.5 py-1.5 leading-relaxed">
                    {connectionStatus.tokenMessage}
                  </p>
                )}

              {connectionStatus.guidance && (
                <p className="text-[11px] text-amber-950 leading-relaxed pt-1 border-t border-amber-200/70">
                  {connectionStatus.guidance}
                </p>
              )}
            </div>
          )}

          {/* Synchronized Metadata Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">Đang cài đặt</span>
              <span className="font-semibold text-slate-900 tabular-nums text-right">
                v{installedVersion.versionName} · Build {installedVersion.versionCode}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">Tên gói (Package ID)</span>
              <span className="font-mono font-semibold text-[#007070] min-w-0 truncate text-right">
                {APK_META.targetPackageId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">Nguồn phát hành</span>
              <span className="font-mono text-slate-800 min-w-0 truncate text-right">
                {releaseInfo?.repository
                  ? `${releaseInfo.repository}${releaseInfo.isPrivateRepo ? ' (Private)' : ''}`
                  : 'GitHub Releases'}
              </span>
            </div>

            {releaseInfo && (
              <>
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                  <span className="text-slate-500 shrink-0">Phiên bản Release</span>
                  <span className="font-semibold text-[#007070] tabular-nums text-right">
                    {releaseInfo.tagName} ({releaseVersionLabel})
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Tệp APK (Assets)</span>
                  <span className="font-mono font-medium text-slate-900 min-w-0 truncate text-right">
                    {apkAsset ? `${apkAsset.name} · ${formatBytesCompact(apkAsset.size)}` : 'Chưa có tệp .apk'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Ngày phát hành</span>
                  <span className="text-slate-800 tabular-nums text-right">
                    {formatReleaseDateVi(releaseInfo.publishedAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Đồng bộ gần nhất</span>
                  <span className="text-slate-700 tabular-nums text-right">
                    {formatReleaseDateVi(releaseInfo.syncedAt)}
                    {releaseInfo.fromCache ? ' (Cache)' : ''}
                  </span>
                </div>
              </>
            )}

            {(releaseInfo?.certSha256 || releaseInfo?.apkSha256) && (
              <div className="pt-1.5 border-t border-slate-200/70 space-y-0.5">
                <div className="text-[11px] text-slate-500">
                  Chữ ký V1/V2/V3 ({releaseInfo.keyAlgorithm || 'RSA'}) &amp; SHA-256
                </div>
                {releaseInfo.certSha256 && (
                  <div className="font-mono text-[10px] text-slate-500 break-all tabular-nums">
                    Cert SHA-256: {releaseInfo.certSha256}
                  </div>
                )}
                {releaseInfo.apkSha256 && (
                  <div className="font-mono text-[10px] text-slate-500 break-all tabular-nums">
                    APK SHA-256: {releaseInfo.apkSha256}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Release Notes Collapsible */}
          {releaseInfo?.releaseNotes && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setShowReleaseNotes((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <span>Nội dung cập nhật ({releaseInfo.tagName})</span>
                <IconChevronDown
                  className={`w-4 h-4 text-slate-500 transition-transform ${
                    showReleaseNotes ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {showReleaseNotes && (
                <div className="px-3.5 pb-3 pt-1 border-t border-slate-100 max-h-48 overflow-y-auto text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {releaseInfo.releaseNotes}
                </div>
              )}
            </div>
          )}

          {/* Download Progress Bar & Status */}
          {downloadProgress.phase !== 'idle' && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-2 ${
                downloadProgress.phase === 'error'
                  ? 'border-red-200 bg-red-50/70 text-red-900'
                  : downloadProgress.phase === 'completed'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                    : 'border-teal-200 bg-teal-50/70 text-teal-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold truncate">
                  {downloadProgress.message ||
                    (isDownloading
                      ? 'Đang tải APK từ GitHub Releases...'
                      : 'Trạng thái tải xuống')}
                </span>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span>
                    {formatBytesCompact(downloadProgress.loadedBytes)}
                    {downloadProgress.totalBytes > 0
                      ? ` / ${formatBytesCompact(downloadProgress.totalBytes)}`
                      : ''}
                  </span>
                  {isDownloading && (
                    <span className="font-bold text-[#007070]">
                      {downloadProgress.percent}%
                    </span>
                  )}
                </div>
              </div>

              {(isDownloading || downloadProgress.phase === 'completed') && (
                <div className="w-full h-2 rounded-full bg-black/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      downloadProgress.phase === 'completed'
                        ? 'bg-emerald-600'
                        : 'bg-[#008080]'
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
                    className="min-h-[32px] px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                  >
                    <IconClose className="w-3.5 h-3.5" />
                    <span>Hủy tải</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Native Android Install Confirmation (only after explicit user tap) */}
          {downloadedApkFile && bridge?.installDownloadedApk && (
            <div className="rounded-xl border border-[#008080]/30 bg-teal-50/70 p-3.5 space-y-2.5 text-xs text-teal-950">
              <div className="flex items-start gap-2">
                <IconShield className="w-4 h-4 text-[#007070] mt-0.5 shrink-0" />
                <div className="min-w-0 space-y-0.5 leading-relaxed">
                  <div className="font-semibold">
                    Đã tải xong tệp {downloadedApkFile}
                  </div>
                  <p>
                    Nhấn xác nhận bên dưới để mở trình cài đặt gói Android. Dữ liệu hóa đơn, danh bạ và cấu hình của bạn sẽ được giữ nguyên.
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
                  <span>Cấp quyền cài đặt APK trong Cài đặt Android</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleConfirmInstallDownloadedApk}
                className="w-full min-h-[44px] rounded-xl bg-[#007070] hover:bg-[#005e5e] text-white font-semibold flex items-center justify-center gap-2 px-4"
              >
                <IconCheck className="w-4 h-4" />
                <span>Xác nhận cài đặt bản cập nhật</span>
              </button>

              {installNotice && (
                <p className="text-[11px] text-teal-900 leading-relaxed">
                  {installNotice}
                </p>
              )}
            </div>
          )}

          {/* Primary Download Button */}
          <button
            type="button"
            onClick={() => void handleDownloadReleaseApk()}
            disabled={!apkAsset || isCheckingRelease || isDownloading}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] disabled:bg-slate-300 disabled:text-slate-600 active:scale-[0.99] text-white text-xs sm:text-sm font-semibold transition-all px-3 sm:px-4 text-center"
          >
            {isDownloading ? (
              <>
                <IconLoading className="w-4 h-4 animate-spin" />
                <span className="truncate">
                  Đang tải ({downloadProgress.percent}%)...
                </span>
              </>
            ) : comparisonStatus === 'update-available' ? (
              <>
                <IconDownload className="w-4 h-4" />
                <span className="truncate">
                  Tải xuống và cập nhật ({formatBytesCompact(apkAsset?.size)})
                </span>
              </>
            ) : (
              <>
                <IconDownload className="w-4 h-4" />
                <span className="truncate">
                  {apkAsset
                    ? `Tải tệp APK mới nhất (${formatBytesCompact(apkAsset.size)})`
                    : 'Chưa có tệp APK để tải'}
                </span>
              </>
            )}
          </button>

          {/* Share & Copy Direct Release Asset URL */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleShareApkLink()}
              disabled={!shareableApkUrl}
              title="Chia sẻ link tải APK trực tiếp"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-medium transition-colors px-2 sm:px-3"
            >
              <IconShare className="w-3.5 h-3.5 text-[#008080]" />
              <span className="truncate">Chia sẻ link APK</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyApkLink()}
              disabled={!shareableApkUrl}
              title="Sao chép link APK trực tiếp"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-medium transition-colors px-2 sm:px-3"
            >
              {copiedLink ? (
                <>
                  <IconCheck className="w-3.5 h-3.5 text-[#007070]" />
                  <span className="text-[#007070] truncate">Đã chép</span>
                </>
              ) : (
                <>
                  <IconCopy className="w-3.5 h-3.5 text-slate-500" />
                  <span className="truncate">Sao chép link</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-3.5 text-xs text-amber-950 space-y-1.5 leading-relaxed">
            <div className="font-semibold">
              Hướng dẫn cài đặt &amp; cập nhật trên Android:
            </div>
            <p>
              1. Nhấn <strong>Tải xuống và cập nhật</strong> để lấy tệp{' '}
              <strong>{apkAsset?.name || APK_META.fileName}</strong> trực tiếp từ GitHub Releases Assets.
            </p>
            <p>
              2. Khi mở file APK trên điện thoại, bật{' '}
              <strong>Cho phép cài đặt ứng dụng không xác định</strong> nếu hệ thống yêu cầu.
            </p>
            <p>
              3. Bản phát hành được ký bằng Keystore cố định cho gói{' '}
              <code className="font-mono">{APK_META.targetPackageId}</code> nên có thể cài đè trực tiếp không mất dữ liệu.
            </p>
          </div>
        </div>
      </div>

      {/* Section 2: WebAPK Install, Version Sync & Safe Cache Refresh */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <IconTile tone="neutral" size="xl">
              <IconDevice className="w-5 h-5" />
            </IconTile>
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                WebAPK (Chrome Android / iOS Safari)
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
                Ghim màn hình chính chạy toàn màn hình, hoạt động ngoại tuyến và tự động kiểm tra bản mới.
              </p>
            </div>
          </div>

          {!webApk.isNativeApk && (
            <button
              type="button"
              onClick={() =>
                void webApk.checkForUpdate({
                  includeGithub: true,
                  userInitiated: true,
                })
              }
              disabled={webApk.isChecking || webApk.isUpdating}
              title="Kiểm tra phiên bản WebAPK"
              aria-label="Kiểm tra phiên bản WebAPK"
              className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#007070] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 active:scale-95 transition-all"
            >
              <IconRefresh
                className={`w-3.5 h-3.5 ${webApk.isChecking ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Kiểm tra</span>
            </button>
          )}
        </div>

        {/* WebAPK Version & Cache Sync Summary */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 shrink-0">Chế độ chạy</span>
            <span className="font-semibold text-slate-900 text-right">
              {webApk.isNativeApk
                ? 'Ứng dụng Android APK gốc'
                : webApk.isStandaloneWebApk || isInstalled
                  ? 'WebAPK độc lập (Toàn màn hình)'
                  : 'Trình duyệt Web'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 shrink-0">Phiên bản WebAPK</span>
            <span className="font-semibold text-[#007070] tabular-nums text-right">
              v{webApk.currentVersion.versionName} · Build {webApk.currentVersion.buildNumber}
            </span>
          </div>
          {!webApk.isNativeApk && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 shrink-0">Service Worker</span>
                <span className="font-medium text-slate-800 text-right">
                  {webApk.isOffline
                    ? 'Ngoại tuyến (Cache sẵn sàng)'
                    : webApk.swRegistered
                      ? 'Đã kích hoạt ngoại tuyến'
                      : 'Đang đồng bộ trình duyệt'}
                </span>
              </div>
              {webApk.serverVersion && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Bản mới trên máy chủ</span>
                  <span className="font-medium text-slate-900 tabular-nums text-right">
                    v{webApk.serverVersion.versionName} · Build{' '}
                    {webApk.serverVersion.buildNumber}
                  </span>
                </div>
              )}
              {(webApk.githubRelease || releaseInfo) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 shrink-0">GitHub Releases</span>
                  <span className="font-medium text-slate-800 tabular-nums text-right">
                    {(webApk.githubRelease || releaseInfo)?.tagName} (v
                    {(webApk.githubRelease || releaseInfo)?.versionName})
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Update Status Notice */}
        {!webApk.isNativeApk && webApk.updateAvailable ? (
          <div className="rounded-xl border border-teal-200 bg-teal-50/90 px-3.5 py-2.5 text-xs text-teal-950 space-y-2">
            <div className="flex items-start gap-2">
              <IconSuccess className="w-4 h-4 text-[#008080] mt-0.5 shrink-0" />
              <div className="min-w-0 leading-relaxed">
                <div className="font-semibold">
                  Đã có phiên bản WebAPK mới (v
                  {webApk.serverVersion?.versionName ||
                    webApk.currentVersion.versionName}{' '}
                  · Build{' '}
                  {webApk.serverVersion?.buildNumber ||
                    webApk.currentVersion.buildNumber}
                  )
                </div>
                <p>
                  Nhấn cập nhật để làm mới giao diện &amp; mã nguồn. Toàn bộ hóa đơn, danh bạ và cấu hình của bạn vẫn được giữ nguyên.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={webApk.isUpdating}
              onClick={() => void webApk.applyUpdate()}
              className="w-full min-h-[42px] rounded-xl bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white font-semibold flex items-center justify-center gap-2 px-4 transition-colors"
            >
              <IconRefresh
                className={`w-4 h-4 ${webApk.isUpdating ? 'animate-spin' : ''}`}
              />
              <span>
                {webApk.isUpdating
                  ? 'Đang cập nhật WebAPK...'
                  : 'Cập nhật WebAPK & tải lại ngay'}
              </span>
            </button>
          </div>
        ) : !webApk.isNativeApk && webApk.statusMessage ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed">
            {webApk.statusMessage}
          </div>
        ) : null}

        {isInstalled ? (
          <div className="flex items-center gap-2 rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-teal-900">
            <IconSuccess className="w-4 h-4 text-[#008080] shrink-0" />
            <span>WebAPK đã được cài đặt trên thiết bị này.</span>
          </div>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={install}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-[#008080] text-[#007070] hover:bg-teal-50 text-sm font-semibold transition-colors px-4"
          >
            <IconDownload className="w-4 h-4" />
            <span>Ghim WebAPK vào màn hình chính</span>
          </button>
        ) : isIOS ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
            <div className="font-semibold text-slate-900">
              Trên iPhone / iPad (Safari):
            </div>
            <p>
              Nhấn nút <strong>Chia sẻ</strong> ở thanh dưới Safari → chọn{' '}
              <strong>Thêm vào Màn hình chính</strong>.
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
            Mở bằng Chrome trên Android → menu <strong>⋮</strong> →{' '}
            <strong>Cài đặt ứng dụng</strong> (hoặc <strong>Thêm vào màn hình chính</strong>).
          </div>
        )}

        {!webApk.isNativeApk && (
          <button
            type="button"
            disabled={webApk.isUpdating}
            onClick={() => void webApk.applyUpdate({ forceClearCache: true })}
            className="w-full min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs font-medium transition-colors px-3"
          >
            <IconRefresh
              className={`w-3.5 h-3.5 text-[#008080] ${
                webApk.isUpdating ? 'animate-spin' : ''
              }`}
            />
            <span>Làm mới bộ nhớ đệm &amp; tải lại (giữ nguyên dữ liệu)</span>
          </button>
        )}
      </div>

      {/* Section 2.5: Storage & Install Permissions (Android Native / Web) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <IconTile tone="brand" size="xl">
            <IconStorage className="w-5 h-5" />
          </IconTile>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Quyền bộ nhớ &amp; cài đặt bản cập nhật
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
              Cho phép lưu hóa đơn vào{' '}
              <span className="font-mono text-slate-800">{DEFAULT_IMAGES_FOLDER_LABEL}</span>{' '}
              và mở trình cài đặt APK khi bạn xác nhận cập nhật.
            </p>
          </div>
        </div>

        {bridge?.requestStoragePermission ? (
          <div className="space-y-2">
            {storageGranted ? (
              <div className="flex items-center gap-2 rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-teal-900">
                <IconSuccess className="w-4 h-4 text-[#008080]" />
                <span>Đã cấp quyền truy cập bộ nhớ máy.</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleRequestStorage}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold transition-colors px-4"
              >
                <IconStorage className="w-4 h-4" />
                <span>Cấp quyền truy cập bộ nhớ máy</span>
              </button>
            )}

            {bridge?.canRequestPackageInstalls && (
              canInstallPackages ? (
                <div className="flex items-center gap-2 rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-teal-900">
                  <IconSuccess className="w-4 h-4 text-[#008080]" />
                  <span>Đã cấp quyền cài đặt tệp APK cập nhật.</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenInstallPermissionSettings}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs sm:text-sm font-semibold transition-colors px-4"
                >
                  <IconShield className="w-4 h-4 text-amber-700" />
                  <span>Cấp quyền cài đặt APK từ ứng dụng này</span>
                </button>
              )
            )}
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed">
            Trong bản cài đặt APK Android, ứng dụng đã tích hợp sẵn quyền bộ nhớ (<code className="font-mono">READ_MEDIA_IMAGES</code>, <code className="font-mono">WRITE_EXTERNAL_STORAGE</code>) và quyền cài gói (<code className="font-mono">REQUEST_INSTALL_PACKAGES</code>). Trên trình duyệt web, tệp APK được tải về thư mục <strong>Tải xuống (Downloads)</strong>.
          </div>
        )}
      </div>

      {/* Section 3: Driver Defaults & Thermal Paper */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <IconPrinter className="w-5 h-5 text-[#008080]" />
          <h2 className="text-base font-semibold text-slate-900">
            Cấu hình mặc định cho tài xế &amp; khổ giấy
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Tên tài xế mặc định
            </label>
            <input
              type="text"
              value={profile.driverName}
              onChange={(e) =>
                onUpdateProfile({ ...profile, driverName: e.target.value })
              }
              placeholder="Lưu sẵn khi tạo biên lai tay"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Biển số xe mặc định
            </label>
            <input
              type="text"
              value={profile.vehicleLicensePlate}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  vehicleLicensePlate: e.target.value,
                })
              }
              placeholder="VD: 30K-682.19"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5">
            Khổ giấy máy in nhiệt mặc định
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(['58mm', '80mm'] as PaperWidth[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() =>
                  onUpdateProfile({ ...profile, defaultPaperWidth: w })
                }
                className={`min-h-[44px] rounded-xl border text-sm font-medium transition-colors ${
                  profile.defaultPaperWidth === w
                    ? 'border-[#008080] bg-teal-50 text-[#007070]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {w === '58mm' ? 'Khổ K57 (58mm)' : 'Khổ K80 (80mm)'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Section 4: Reproducible Build & Sign Script for Developers (Collapsed by default) */}
      <div className="rounded-[20px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#1C1C1E] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)] transition-colors">
        <button
          type="button"
          onClick={() => setShowBuildScript((prev) => !prev)}
          aria-expanded={showBuildScript}
          aria-controls="apk-build-sign-source-panel"
          className="w-full px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] active:bg-black/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] focus-visible:ring-inset"
        >
          <div className="flex items-center gap-3 min-w-0">
            <IconTile tone="neutral" size="md">
              <IconFileCode className="w-4 h-4" />
            </IconTile>
            <h2 className="text-[14px] sm:text-[15px] font-semibold tracking-tight text-[#1C1C1E] dark:text-white truncate">
              Mã nguồn đóng gói &amp; Ký số lại APK
            </h2>
          </div>
          <span
            aria-hidden="true"
            className={`w-7 h-7 rounded-full bg-black/[0.04] dark:bg-white/[0.08] flex items-center justify-center text-[#6E6E73] dark:text-[#AEAEB2] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              showBuildScript ? 'rotate-180 bg-[#008080]/10 text-[#008080]' : 'rotate-0'
            }`}
          >
            <IconChevronDown className="w-4 h-4" />
          </span>
        </button>

        <div
          id="apk-build-sign-source-panel"
          aria-hidden={!showBuildScript}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            showBuildScript
              ? 'grid-rows-[1fr] opacity-100 visible'
              : 'grid-rows-[0fr] opacity-0 invisible pointer-events-none'
          }`}
        >
          <div className="overflow-hidden">
            {showBuildScript && (
              <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3">
                <p className="text-xs text-slate-500">
                  Dùng khi muốn tự build bản cập nhật mới bằng Capacitor &amp; apksigner
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Tên ứng dụng Android
                    </label>
                    <input
                      type="text"
                      value={pkgAppName}
                      onChange={(e) => setPkgAppName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Tên gói mới (Package ID)
                    </label>
                    <input
                      type="text"
                      value={pkgAppId}
                      onChange={(e) => setPkgAppId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Version Name · Version Code
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={pkgVersionName}
                        onChange={(e) => setPkgVersionName(e.target.value)}
                        placeholder={CURRENT_APP_VERSION_NAME}
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
                      />
                      <input
                        type="text"
                        value={pkgVersionCode}
                        onChange={(e) => setPkgVersionCode(e.target.value)}
                        placeholder={String(CURRENT_APP_BUILD_NUMBER)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Keystore Alias (RSA 4096-bit)
                    </label>
                    <input
                      type="text"
                      value={pkgAlias}
                      onChange={(e) => setPkgAlias(e.target.value)}
                      placeholder="E-SMART-POS"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                    />
                  </div>
                </div>

                {pkgError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
                    {pkgError}
                  </div>
                )}

                <div className="rounded-xl bg-teal-50/70 border border-teal-200/80 px-3 py-2 text-xs text-teal-950 flex flex-wrap items-center justify-between gap-2">
                  <span>File xuất bản dự kiến:</span>
                  <span className="font-mono font-semibold">{releaseFileName}</span>
                </div>

                <pre className="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {capacitorConfigSnippet}
                </pre>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={downloadKeystoreScript}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors px-3"
                  >
                    <IconDownload className="w-4 h-4" />
                    <span>Tải script tạo Keystore mới</span>
                  </button>
                  <button
                    type="button"
                    onClick={downloadCapacitorFiles}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold transition-colors px-3"
                  >
                    <IconDownload className="w-4 h-4" />
                    <span>Tải script đóng gói &amp; ký APK</span>
                  </button>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1 leading-relaxed">
                  <div className="font-semibold text-slate-900">
                    Đóng gói &amp; ký tự động qua GitHub Actions (.github/workflows/build-release-apk.yml):
                  </div>
                  <p>
                    Thêm 4 GitHub Secrets: <code className="font-mono">ANDROID_KEYSTORE_BASE64</code>, <code className="font-mono">ANDROID_KEYSTORE_PASSWORD</code>, <code className="font-mono">ANDROID_KEY_ALIAS</code>, <code className="font-mono">ANDROID_KEY_PASSWORD</code> — sau đó chạy workflow <strong>Build &amp; Sign E-SMART POS Release APK</strong> với <code className="font-mono">app_id={sanitizedAppId}</code>.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
