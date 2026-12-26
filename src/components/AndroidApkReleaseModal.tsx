import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Sparkles } from 'lucide-react';
import { CURRENT_APP_BUILD_NUMBER, CURRENT_APP_VERSION_NAME } from '../data/changelog';
import { fetchLatestGithubRelease, GithubLatestReleaseInfo } from '../utils/githubReleases';
import { detectAppPlatform } from '../utils/platformDetection';
import { getAndroidBridge } from '../utils/thermalPrinter';
import { AppPopup } from './ui/AppPopup';

export const AndroidApkReleaseModal: React.FC = () => {
  const [release, setRelease] = useState<GithubLatestReleaseInfo | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    const platform = detectAppPlatform();
    if (!platform.isAndroidApk) {
      return;
    }

    const dismissedKey = 'esmart_android_apk_update_dismissed_v1';
    if (sessionStorage.getItem(dismissedKey) === 'true') {
      return;
    }

    let isMounted = true;
    async function checkRelease() {
      try {
        const data = await fetchLatestGithubRelease({ force: false });
        if (!isMounted || !data) return;

        const remoteCode =
          typeof data.versionCode === 'number' && Number.isFinite(data.versionCode)
            ? data.versionCode
            : 0;
        const localCode = CURRENT_APP_BUILD_NUMBER;

        const hasNewerCode = remoteCode > localCode;
        const hasNewerSemver =
          data.versionName && data.versionName !== CURRENT_APP_VERSION_NAME;

        if (hasNewerCode || hasNewerSemver) {
          setRelease(data);
          setIsOpen(true);
        }
      } catch {
        // Silent fallback on network/GitHub failure
      }
    }

    void checkRelease();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleDismiss = () => {
    setIsOpen(false);
    try {
      sessionStorage.setItem('esmart_android_apk_update_dismissed_v1', 'true');
    } catch {
      // Ignore
    }
  };

  const handleUpdateNow = () => {
    if (!release) return;
    const apkUrl =
      release.apkAsset?.directAssetUrl ||
      release.apkAsset?.githubBrowserDownloadUrl;
    if (!apkUrl) {
      setDownloadError(
        'Không tìm thấy liên kết tải tệp APK trên GitHub Releases.'
      );
      return;
    }

    const bridge = getAndroidBridge();
    const fileName =
      release.apkAsset?.name || `e-smart-pos-${release.tagName}.apk`;

    if (bridge?.startApkDownload) {
      setIsDownloading(true);
      setDownloadError(null);
      try {
        const res = bridge.startApkDownload(apkUrl, fileName);
        if (typeof res === 'string' && res.startsWith('ERR:')) {
          setDownloadError(res.replace('ERR:', ''));
          setIsDownloading(false);
        } else {
          handleDismiss();
        }
      } catch (err) {
        setDownloadError(
          err instanceof Error ? err.message : 'Không thể khởi chạy tải APK.'
        );
        setIsDownloading(false);
      }
    } else {
      try {
        window.open(apkUrl, '_blank');
        handleDismiss();
      } catch {
        setDownloadError('Không thể mở liên kết tải APK.');
      }
    }
  };

  if (!isOpen || !release) {
    return null;
  }

  const remoteVer = release.versionName || release.tagName;
  const remoteBuild = release.versionCode ?? '—';
  const notes = (release.releaseNotes || '').trim();

  return (
    <AppPopup
      isOpen={isOpen}
      onClose={handleDismiss}
      variant="center"
      surface="glass"
      size="md"
      zIndexClass="z-[95]"
      ariaLabel="Thông báo cập nhật phiên bản Android APK"
      hideHeader
      dismissible={!isDownloading}
      enableHistoryBack={true}
      containerClassName="bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl border-white/80 dark:border-white/[0.14]"
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDismiss}
            className="min-h-[46px] rounded-2xl border border-slate-200/90 dark:border-white/[0.12] bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-sm font-semibold text-slate-800 dark:text-white inline-flex items-center justify-center transition-all active:scale-[0.98]"
          >
            Để sau
          </button>
          <button
            type="button"
            disabled={isDownloading}
            onClick={handleUpdateNow}
            className="min-h-[46px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(0,128,128,0.28)] transition-all active:scale-[0.98]"
          >
            {isDownloading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                <span>Đang tải...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span>Cập nhật ngay</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <div className="p-5 sm:p-6 space-y-4">
        {/* Header Icon + NEW badge */}
        <div className="flex items-center justify-between">
          <div className="w-14 h-14 rounded-[20px] bg-gradient-to-br from-[#008080] to-[#0284C7] text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,128,128,0.3)] apk-gentle-pulse">
            <Sparkles className="w-7 h-7" strokeWidth={2} />
          </div>
          <span className="px-2.5 py-1 rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-400 text-xs font-bold tracking-wide border border-orange-500/30 animate-pulse">
            NEW
          </span>
        </div>

        {/* Title */}
        <div className="space-y-1">
          <h3 className="text-[18px] font-bold text-[#1C1C1E] dark:text-white tracking-tight">
            ĐÃ CÓ PHIÊN BẢN MỚI!
          </h3>
          <p className="text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
            Phiên bản ứng dụng Android APK mới đã sẵn sàng phát hành trên GitHub.
          </p>
        </div>

        {/* Version Comparison Box */}
        <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.04] dark:border-white/[0.06] p-3.5 flex items-center justify-between text-xs">
          <div className="text-left min-w-0">
            <span className="text-slate-500 dark:text-slate-400 block text-[10.5px] uppercase font-medium">
              Đang cài đặt
            </span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              v{CURRENT_APP_VERSION_NAME} · b{CURRENT_APP_BUILD_NUMBER}
            </span>
          </div>
          <div className="w-px h-6 bg-black/10 dark:bg-white/10 shrink-0 mx-2" />
          <div className="text-right min-w-0">
            <span className="text-[#008080] dark:text-[#5EEAD4] block text-[10.5px] uppercase font-bold">
              Bản mới GitHub
            </span>
            <span className="font-mono font-bold text-[#007070] dark:text-[#5EEAD4]">
              v{remoteVer} · b{remoteBuild}
            </span>
          </div>
        </div>

        {/* Release Notes */}
        {notes && (
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Nội dung thay đổi:
            </span>
            <div className="max-h-36 overflow-y-auto overscroll-contain rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-200/80 dark:border-white/10 p-3 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
              {notes}
            </div>
          </div>
        )}

        {downloadError && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
            {downloadError}
          </div>
        )}
      </div>
    </AppPopup>
  );
};
