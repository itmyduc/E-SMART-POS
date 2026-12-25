import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  Github,
  HardDriveDownload,
  Loader2,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { AppPopup } from './ui/AppPopup';
import {
  ApkDownloadProgress,
  GithubLatestReleaseInfo,
  InstalledAppVersion,
  formatBytesCompact,
} from '../utils/githubReleases';

export type ApkModalMode = 'none' | 'download' | 'install';

export interface ApkUpdateFlowModalProps {
  mode: ApkModalMode;
  releaseInfo: GithubLatestReleaseInfo | null;
  installedVersion: InstalledAppVersion;
  downloadProgress: ApkDownloadProgress;
  downloadedApkFile: string | null;
  isLatestRelease: boolean;
  isNativeAndroidInstaller: boolean;
  canInstallPackages: boolean | null;
  installNotice: string | null;
  installNoticeTone?: 'info' | 'warning' | 'error';
  onCancelDownload: () => void;
  onRetryDownload: () => void;
  onClose: () => void;
  onConfirmInstall: () => void;
  onOpenPermissionSettings: () => void;
  onSwitchToInstall?: () => void;
}

type DownloadVisualStage =
  | 'connecting'
  | 'downloading'
  | 'completed'
  | 'cancelled'
  | 'error';

function resolveDownloadStage(
  progress: ApkDownloadProgress
): DownloadVisualStage {
  if (progress.phase === 'completed') return 'completed';
  if (progress.phase === 'cancelled') return 'cancelled';
  if (progress.phase === 'error') return 'error';

  const msg = (progress.message || '').toLowerCase();
  if (
    progress.phase === 'idle' ||
    (progress.loadedBytes <= 0 &&
      progress.percent <= 0 &&
      (msg.includes('kết nối') || msg.length === 0))
  ) {
    return 'connecting';
  }
  return 'downloading';
}

function truncateSha256(hash: string): string {
  const clean = hash.trim();
  if (clean.length <= 20) return clean;
  return `${clean.slice(0, 10)}…${clean.slice(-8)}`;
}

export const ApkUpdateFlowModal: React.FC<ApkUpdateFlowModalProps> = ({
  mode,
  releaseInfo,
  installedVersion,
  downloadProgress,
  downloadedApkFile,
  isLatestRelease,
  isNativeAndroidInstaller,
  canInstallPackages,
  installNotice,
  installNoticeTone = 'info',
  onCancelDownload,
  onRetryDownload,
  onClose,
  onConfirmInstall,
  onOpenPermissionSettings,
  onSwitchToInstall,
}) => {
  const [copiedSha, setCopiedSha] = useState(false);

  const isOpen = mode !== 'none';
  const stage = resolveDownloadStage(downloadProgress);
  const isBusyDownloading =
    mode === 'download' && (stage === 'connecting' || stage === 'downloading');

  useEffect(() => {
    if (!isOpen) {
      setCopiedSha(false);
    }
  }, [isOpen, mode]);

  const apkAsset = releaseInfo?.apkAsset ?? null;
  const repoSlug = releaseInfo?.repository || 'itmyduc/E-SMART-POS';
  const versionLabel = releaseInfo?.tagName
    ? releaseInfo.tagName
    : releaseInfo?.versionName
      ? `v${releaseInfo.versionName}`
      : '—';
  const fileName =
    downloadedApkFile ||
    downloadProgress.savedFileName ||
    apkAsset?.name ||
    'e-smart-pos-release.apk';
  const totalBytes =
    downloadProgress.totalBytes > 0
      ? downloadProgress.totalBytes
      : apkAsset?.size || 0;
  const loadedBytes = Math.max(0, downloadProgress.loadedBytes || 0);
  const effectivePercent =
    stage === 'completed'
      ? 100
      : Math.max(0, Math.min(100, Math.round(downloadProgress.percent || 0)));
  const isIndeterminate =
    stage === 'connecting' ||
    (stage === 'downloading' && totalBytes <= 0 && effectivePercent <= 0);
  const sha256Hash = releaseInfo?.apkSha256?.trim() || null;

  const handleCopySha = async () => {
    if (!sha256Hash) return;
    try {
      await navigator.clipboard.writeText(sha256Hash);
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const statusMeta: Record<
    DownloadVisualStage,
    {
      label: string;
      connectionText: string;
      accentText: string;
      iconWrap: string;
      barColor: string;
    }
  > = {
    connecting: {
      label: 'Đang kết nối',
      connectionText: 'Đang thiết lập kết nối GitHub',
      accentText: 'text-[#008080] dark:text-[#5EEAD4]',
      iconWrap:
        'bg-slate-900 dark:bg-white/10 text-white shadow-[0_8px_24px_rgba(15,23,42,0.22)]',
      barColor: 'bg-[#008080]',
    },
    downloading: {
      label: 'Đang tải',
      connectionText: 'Đã kết nối · Đang nhận tệp APK',
      accentText: 'text-[#008080] dark:text-[#5EEAD4]',
      iconWrap:
        'bg-[#008080] text-white shadow-[0_8px_24px_rgba(0,128,128,0.28)]',
      barColor: 'bg-[#008080]',
    },
    completed: {
      label: 'Hoàn tất',
      connectionText: 'Tải xuống hoàn tất từ GitHub',
      accentText: 'text-emerald-700 dark:text-emerald-400',
      iconWrap:
        'bg-emerald-600 text-white shadow-[0_8px_24px_rgba(5,150,105,0.28)]',
      barColor: 'bg-emerald-600',
    },
    cancelled: {
      label: 'Đã hủy',
      connectionText: 'Đã ngắt tải xuống theo yêu cầu',
      accentText: 'text-amber-700 dark:text-amber-400',
      iconWrap:
        'bg-amber-500 text-white shadow-[0_8px_24px_rgba(245,158,11,0.24)]',
      barColor: 'bg-amber-500',
    },
    error: {
      label: 'Thất bại',
      connectionText: 'Gián đoạn kết nối hoặc lỗi tệp',
      accentText: 'text-red-600 dark:text-red-400',
      iconWrap:
        'bg-red-600 text-white shadow-[0_8px_24px_rgba(220,38,38,0.24)]',
      barColor: 'bg-red-500',
    },
  };

  const currentMeta = statusMeta[stage];

  const renderDownloadFooter = () => {
    if (stage === 'connecting' || stage === 'downloading') {
      return (
        <button
          type="button"
          onClick={onCancelDownload}
          className="w-full min-h-[48px] rounded-2xl border border-slate-200/90 dark:border-white/[0.12] bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-sm font-semibold text-slate-800 dark:text-white inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
        >
          <X className="w-4 h-4" />
          <span>Hủy tải xuống</span>
        </button>
      );
    }

    if (stage === 'completed') {
      return (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-2xl border border-slate-200/90 dark:border-white/[0.12] bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-sm font-semibold text-slate-800 dark:text-white inline-flex items-center justify-center transition-all active:scale-[0.98]"
          >
            Để sau
          </button>
          <button
            type="button"
            onClick={() => onSwitchToInstall?.()}
            className="min-h-[48px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(0,128,128,0.26)] transition-all active:scale-[0.98]"
          >
            <PackageCheck className="w-4 h-4" />
            <span>Tiếp tục</span>
          </button>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[48px] rounded-2xl border border-slate-200/90 dark:border-white/[0.12] bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-sm font-semibold text-slate-800 dark:text-white inline-flex items-center justify-center transition-all active:scale-[0.98]"
        >
          Đóng
        </button>
        <button
          type="button"
          onClick={onRetryDownload}
          disabled={!apkAsset}
          className="min-h-[48px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(0,128,128,0.26)] transition-all active:scale-[0.98]"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{stage === 'cancelled' ? 'Tải lại' : 'Thử lại'}</span>
        </button>
      </div>
    );
  };

  const renderInstallFooter = () => {
    if (isNativeAndroidInstaller) {
      return (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-2xl border border-slate-200/90 dark:border-white/[0.12] bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-sm font-semibold text-slate-800 dark:text-white inline-flex items-center justify-center transition-all active:scale-[0.98]"
          >
            Để sau
          </button>
          <button
            type="button"
            onClick={onConfirmInstall}
            className="min-h-[48px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(0,128,128,0.28)] transition-all active:scale-[0.98]"
          >
            <Download className="w-4 h-4" />
            <span>Cài đặt ngay</span>
          </button>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[48px] rounded-2xl border border-slate-200/90 dark:border-white/[0.12] bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-sm font-semibold text-slate-800 dark:text-white inline-flex items-center justify-center transition-all active:scale-[0.98]"
        >
          Để sau
        </button>
        <button
          type="button"
          onClick={onRetryDownload}
          disabled={!apkAsset}
          className="min-h-[48px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(0,128,128,0.26)] transition-all active:scale-[0.98]"
        >
          <HardDriveDownload className="w-4 h-4" />
          <span>Tải lại APK</span>
        </button>
      </div>
    );
  };

  return (
    <AppPopup
      isOpen={isOpen}
      onClose={onClose}
      variant="center"
      surface="glass"
      size="sm"
      zIndexClass="z-[80]"
      ariaLabel={
        mode === 'install'
          ? 'Xác nhận cài đặt APK E-SMART POS'
          : 'Tải tập tin APK từ GitHub Releases'
      }
      hideHeader
      dismissible={!isBusyDownloading}
      enableHistoryBack={true}
      containerClassName="bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-2xl border-white/70 dark:border-white/[0.12]"
      footer={mode === 'install' ? renderInstallFooter() : renderDownloadFooter()}
    >
      {mode === 'download' ? (
        <div key="apk-download-view" className="apk-view-swap p-5 sm:p-6 space-y-5">
          {/* Close corner button when not actively downloading */}
          {!isBusyDownloading && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.1] dark:hover:bg-white/[0.14] text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors active:scale-95"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Hero Icon + Title */}
          <div className="flex flex-col items-center text-center space-y-3 pt-1">
            <div className="relative">
              <div
                className={`w-16 h-16 rounded-[20px] flex items-center justify-center transition-colors duration-300 ${currentMeta.iconWrap} ${
                  stage === 'connecting' || stage === 'downloading'
                    ? 'apk-gentle-pulse'
                    : 'apk-check-pop'
                }`}
              >
                {stage === 'completed' ? (
                  <CheckCircle2 className="w-8 h-8" strokeWidth={2.2} />
                ) : stage === 'error' ? (
                  <XCircle className="w-8 h-8" strokeWidth={2.2} />
                ) : stage === 'cancelled' ? (
                  <AlertTriangle className="w-8 h-8" strokeWidth={2.2} />
                ) : (
                  <Github className="w-8 h-8" strokeWidth={1.9} />
                )}
              </div>

              {(stage === 'connecting' || stage === 'downloading') && (
                <div className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-white dark:bg-[#2C2C2E] border border-slate-200/80 dark:border-white/[0.14] shadow-sm flex items-center justify-center text-[#008080] dark:text-[#5EEAD4]">
                  {stage === 'connecting' ? (
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2.4} />
                  ) : (
                    <Download className="w-3.5 h-3.5" strokeWidth={2.4} />
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1 max-w-[300px]">
              <h3 className="text-[18px] font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                E-SMART POS
              </h3>
              <div className="flex items-center justify-center flex-wrap gap-x-1.5 gap-y-0.5 text-[13px] text-slate-600 dark:text-slate-300">
                <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {versionLabel}
                </span>
                {isLatestRelease && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#008080] dark:text-[#5EEAD4]">
                      <BadgeCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                      <span>Mới nhất</span>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Real Connection & Status Row */}
          <div className="rounded-2xl bg-slate-100/80 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] px-4 py-3 space-y-2.5 text-[12px]">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                {stage === 'error' ? (
                  <WifiOff className="w-3.5 h-3.5 text-red-500 shrink-0" />
                ) : (
                  <Wifi
                    className={`w-3.5 h-3.5 shrink-0 ${
                      stage === 'connecting'
                        ? 'text-slate-400'
                        : stage === 'cancelled'
                          ? 'text-amber-500'
                          : 'text-[#008080] dark:text-[#5EEAD4]'
                    }`}
                  />
                )}
                <span>Trạng thái</span>
              </span>
              <span className={`font-semibold inline-flex items-center gap-1.5 ${currentMeta.accentText}`}>
                {stage === 'connecting' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {stage === 'downloading' && <HardDriveDownload className="w-3.5 h-3.5" />}
                {stage === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                {stage === 'cancelled' && <AlertTriangle className="w-3.5 h-3.5" />}
                {stage === 'error' && <XCircle className="w-3.5 h-3.5" />}
                <span>{currentMeta.label}</span>
              </span>
            </div>

            <div className="h-px bg-slate-200/70 dark:bg-white/[0.07]" />

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">Nguồn</span>
              <span className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
                {repoSlug}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">Tệp APK</span>
              <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[195px]">
                {fileName}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">Dung lượng</span>
              <span className="font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                {totalBytes > 0 ? formatBytesCompact(totalBytes) : 'Đang xác định'}
              </span>
            </div>
          </div>

          {/* Animated Progress Section */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[12px] font-medium text-slate-600 dark:text-slate-300 truncate">
                {stage === 'error'
                  ? 'Không thể hoàn tất tải xuống'
                  : stage === 'cancelled'
                    ? 'Tiến trình đã được dừng'
                    : stage === 'completed'
                      ? isNativeAndroidInstaller
                        ? 'Đang chuyển sang xác nhận cài đặt…'
                        : 'Tệp APK đã sẵn sàng trên thiết bị'
                      : currentMeta.connectionText}
              </span>
              <span
                className={`text-[18px] font-bold font-mono tabular-nums shrink-0 leading-none ${currentMeta.accentText}`}
              >
                {isIndeterminate ? '—' : `${effectivePercent}%`}
              </span>
            </div>

            {/* Track */}
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={isIndeterminate ? undefined : effectivePercent}
              aria-label="Tiến trình tải xuống APK"
              className="relative w-full h-2.5 rounded-full bg-slate-200/90 dark:bg-white/[0.12] overflow-hidden"
            >
              {isIndeterminate ? (
                <div
                  className={`absolute inset-y-0 left-0 w-1/2 rounded-full apk-indeterminate ${currentMeta.barColor}`}
                />
              ) : (
                <div
                  className={`relative h-full rounded-full transition-[width] duration-200 ease-out overflow-hidden ${currentMeta.barColor}`}
                  style={{ width: `${effectivePercent}%` }}
                >
                  {stage === 'downloading' && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent apk-shimmer"
                    />
                  )}
                </div>
              )}
            </div>

            {/* Loaded / Total bytes */}
            <div className="flex items-center justify-between text-[12px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>
                {formatBytesCompact(loadedBytes)}
                {totalBytes > 0 ? ` / ${formatBytesCompact(totalBytes)}` : ''}
              </span>
              <span className="font-sans text-[11px] truncate max-w-[165px]">
                {stage === 'connecting'
                  ? 'GitHub Releases Assets'
                  : stage === 'downloading'
                    ? 'Tải trực tiếp HTTPS'
                    : stage === 'completed'
                      ? 'Đã lưu tệp'
                      : ''}
              </span>
            </div>

            {/* Real error / cancel message */}
            {(stage === 'error' || stage === 'cancelled') && downloadProgress.message && (
              <div
                className={`mt-1 rounded-xl px-3.5 py-2.5 text-[12px] leading-relaxed flex items-start gap-2 ${
                  stage === 'error'
                    ? 'bg-red-50/95 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 text-red-800 dark:text-red-200'
                    : 'bg-amber-50/95 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                }`}
              >
                {stage === 'error' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                )}
                <span>{downloadProgress.message}</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div key="apk-install-view" className="apk-view-swap p-5 sm:p-6 space-y-5">
          {/* Close corner button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.1] dark:hover:bg-white/[0.14] text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Hero Icon + Title */}
          <div className="flex flex-col items-center text-center space-y-3 pt-1">
            <div className="relative">
              <div className="w-16 h-16 rounded-[20px] bg-[#008080] text-white flex items-center justify-center shadow-[0_10px_28px_rgba(0,128,128,0.28)] apk-check-pop">
                <PackageCheck className="w-8 h-8" strokeWidth={2} />
              </div>
              <div className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-emerald-600 text-white border-2 border-white dark:border-[#1C1C1E] shadow-sm flex items-center justify-center apk-check-pop">
                <Check className="w-3.5 h-3.5" strokeWidth={3} />
              </div>
            </div>

            <div className="space-y-1 max-w-[300px]">
              <h3 className="text-[19px] font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                Sẵn sàng cài đặt
              </h3>
              <p className="text-[13px] text-slate-600 dark:text-slate-300">
                E-SMART POS · <span className="font-mono font-semibold text-slate-900 dark:text-white">{fileName}</span>
              </p>
            </div>
          </div>

          {/* Version Upgrade Comparison Strip */}
          <div className="rounded-2xl bg-slate-100/80 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] p-3.5 flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Hiện tại</div>
              <div className="text-[15px] font-bold text-slate-800 dark:text-slate-200 font-mono tabular-nums truncate">
                v{installedVersion.versionName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Build {installedVersion.versionCode}
              </div>
            </div>

            <div className="w-8 h-8 rounded-full bg-white dark:bg-white/[0.1] border border-slate-200/80 dark:border-white/[0.1] flex items-center justify-center text-[#008080] dark:text-[#5EEAD4] shrink-0">
              <ArrowRight className="w-4 h-4" />
            </div>

            <div className="flex-1 min-w-0 text-right">
              <div className="text-[11px] text-[#008080] dark:text-[#5EEAD4] font-medium">
                Phiên bản mới
              </div>
              <div className="text-[15px] font-bold text-slate-900 dark:text-white font-mono tabular-nums truncate">
                {versionLabel}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {releaseInfo?.versionCode
                  ? `Build ${releaseInfo.versionCode}`
                  : apkAsset
                    ? formatBytesCompact(totalBytes)
                    : '—'}
              </div>
            </div>
          </div>

          {/* Package Details & Integrity Verification */}
          <div className="rounded-2xl bg-slate-100/80 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] px-4 py-3 space-y-2.5 text-[12px]">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Dung lượng APK</span>
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {totalBytes > 0 ? formatBytesCompact(totalBytes) : '—'}
              </span>
            </div>

            <div className="h-px bg-slate-200/70 dark:bg-white/[0.07]" />

            <div className="flex items-center justify-between gap-3">
              <span
                role="img"
                aria-label="Kiểm tra tập tin"
                title="Kiểm tra tập tin"
                className="w-8 h-8 rounded-xl bg-[#008080]/10 dark:bg-[#008080]/20 border border-[#008080]/20 text-[#008080] dark:text-[#5EEAD4] inline-flex items-center justify-center shrink-0"
              >
                <FileCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              </span>
              {isNativeAndroidInstaller ? (
                <span
                  role="img"
                  aria-label="Hợp lệ (định dạng APK)"
                  title="Hợp lệ (định dạng APK)"
                  className="w-8 h-8 rounded-xl bg-emerald-500/12 dark:bg-emerald-500/20 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center shrink-0"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                </span>
              ) : (
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Đã chuyển tải xuống</span>
                </span>
              )}
            </div>

            {sha256Hash && (
              <>
                <div className="h-px bg-slate-200/70 dark:bg-white/[0.07]" />
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>SHA-256</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopySha()}
                    title={`Sao chép SHA-256: ${sha256Hash}`}
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-[#008080] dark:hover:text-[#5EEAD4] transition-colors"
                  >
                    <span className="tabular-nums">{truncateSha256(sha256Hash)}</span>
                    {copiedSha ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Android Install Permission Warning (only when needed) */}
          {isNativeAndroidInstaller && canInstallPackages === false && (
            <div className="rounded-2xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/35 p-3.5 space-y-2.5 text-[12px] text-amber-950 dark:text-amber-100">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Thiết bị chưa bật quyền <strong>Cài đặt ứng dụng không xác định</strong> cho E-SMART POS. Hãy cấp quyền trước khi mở trình cài đặt Android.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenPermissionSettings}
                className="w-full min-h-[42px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-300/80 dark:border-amber-700/80 text-amber-950 dark:text-amber-100 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Mở Cài đặt cấp quyền</span>
              </button>
            </div>
          )}

          {/* Non-native browser/WebAPK note */}
          {!isNativeAndroidInstaller && (
            <p className="text-[12px] text-center text-slate-600 dark:text-slate-300 leading-relaxed px-1">
              Tệp APK đã được tải qua trình duyệt. Mở thông báo tải xuống hoặc thư mục <strong>Tải về (Downloads)</strong> trên điện thoại Android để hoàn tất cài đặt.
            </p>
          )}

          {/* Real installer feedback / error notice */}
          {installNotice && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-[12px] leading-relaxed flex items-start gap-2 ${
                installNoticeTone === 'error'
                  ? 'bg-red-50/95 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 text-red-800 dark:text-red-200'
                  : installNoticeTone === 'warning'
                    ? 'bg-amber-50/95 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                    : 'bg-teal-50/90 dark:bg-teal-950/35 border border-teal-200/80 dark:border-teal-800/60 text-teal-950 dark:text-teal-100'
              }`}
            >
              {installNoticeTone === 'error' ? (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              ) : installNoticeTone === 'warning' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#008080] dark:text-[#5EEAD4]" />
              )}
              <span>{installNotice}</span>
            </div>
          )}

          {/* Data preservation quiet note */}
          {isNativeAndroidInstaller && !installNotice && (
            <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 leading-relaxed">
              Dữ liệu hóa đơn, danh bạ và cấu hình được giữ nguyên khi cập nhật đè.
            </p>
          )}
        </div>
      )}
    </AppPopup>
  );
};
