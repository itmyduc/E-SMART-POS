import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  PackageCheck,
  Settings,
  Smartphone,
} from 'lucide-react';
import {
  compareSemver,
  compareWithInstalledVersion,
  fetchLatestGithubRelease,
  getInstalledAppVersion,
  GithubLatestReleaseInfo,
} from '../utils/githubReleases';
import { detectAppPlatform } from '../utils/platformDetection';
import { BrandMark } from './BrandLogo';
import { AppPopup } from './ui/AppPopup';

const DISMISSED_SESSION_KEY = 'esmart_android_apk_update_dismissed_v1';

export interface AndroidApkReleaseModalProps {
  onNavigateToSettings?: () => void;
}

export const AndroidApkReleaseModal: React.FC<AndroidApkReleaseModalProps> = ({
  onNavigateToSettings,
}) => {
  const [release, setRelease] = useState<GithubLatestReleaseInfo | null>(null);
  const [installedVersion] = useState(() => getInstalledAppVersion());
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const platform = detectAppPlatform();
    if (!platform.isAndroidApk) {
      return;
    }

    try {
      if (sessionStorage.getItem(DISMISSED_SESSION_KEY) === 'true') {
        return;
      }
    } catch {
      // Ignore unavailable sessionStorage
    }

    let isMounted = true;

    async function checkRelease() {
      try {
        const data = await fetchLatestGithubRelease({ force: false });
        if (!isMounted || !data) return;

        const currentInstalled = getInstalledAppVersion();
        const status = compareWithInstalledVersion(data, currentInstalled);

        const remoteCode =
          typeof data.versionCode === 'number' &&
          Number.isFinite(data.versionCode)
            ? data.versionCode
            : 0;
        const hasNewerCode = remoteCode > currentInstalled.versionCode;
        const hasNewerSemver =
          Boolean(data.versionName) &&
          compareSemver(data.versionName, currentInstalled.versionName) > 0;

        if (status === 'update-available' || hasNewerCode || hasNewerSemver) {
          setRelease(data);
          setIsOpen(true);
        }
      } catch {
        // Silent fallback when offline or GitHub request fails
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
      sessionStorage.setItem(DISMISSED_SESSION_KEY, 'true');
    } catch {
      // Ignore unavailable sessionStorage
    }
  };

  const handleUpdateNow = () => {
    handleDismiss();
    onNavigateToSettings?.();
  };

  if (!isOpen || !release) {
    return null;
  }

  const remoteVer = (release.versionName || release.tagName || '').replace(
    /^v/i,
    ''
  );
  const remoteBuild =
    typeof release.versionCode === 'number' &&
    Number.isFinite(release.versionCode)
      ? release.versionCode
      : '—';

  return (
    <AppPopup
      isOpen={isOpen}
      onClose={handleDismiss}
      variant="center"
      surface="glass"
      size="sm"
      zIndexClass="z-[95]"
      ariaLabel="Thông báo cập nhật phiên bản mới E-SMART POS"
      hideHeader
      dismissible
      enableHistoryBack
      containerClassName="bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl border-black/[0.06] dark:border-white/[0.12]"
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDismiss}
            className="min-h-[48px] px-3 rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[13.5px] sm:text-sm font-semibold text-[#1C1C1E] dark:text-white inline-flex items-center justify-center whitespace-nowrap transition-all active:scale-[0.98]"
          >
            Để sau
          </button>
          <button
            type="button"
            onClick={handleUpdateNow}
            className="min-h-[48px] px-3 rounded-2xl bg-gradient-to-r from-[#008080] to-[#0A4D9E] hover:brightness-105 text-white text-[13.5px] sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-[0_8px_20px_rgba(0,128,128,0.28)] transition-all active:scale-[0.98]"
          >
            <Settings className="w-4 h-4 shrink-0" strokeWidth={2.2} />
            <span>Cập nhật ngay</span>
          </button>
        </div>
      }
    >
      <div className="relative overflow-hidden px-5 pt-7 pb-5 sm:px-6 sm:pt-8 sm:pb-6 text-center space-y-5">
        {/* Subtle top ambient gradient sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#008080]/[0.08] via-[#0A4D9E]/[0.04] to-transparent dark:from-[#5EEAD4]/[0.09] dark:via-[#38BDF8]/[0.04]"
        />

        {/* Hero Graphic: App Icon + Prominent Update Emblem */}
        <div className="relative flex justify-center">
          <div className="relative inline-flex items-center justify-center">
            <div
              aria-hidden="true"
              className="absolute -inset-2.5 rounded-[28px] bg-gradient-to-br from-[#008080]/20 via-[#0284C7]/15 to-transparent blur-md"
            />
            <BrandMark
              size={68}
              label="Biểu tượng ứng dụng E-SMART POS"
              className="relative w-[68px] h-[68px] rounded-[20px] shadow-[0_12px_28px_rgba(10,77,158,0.24)] ring-1 ring-black/[0.06] dark:ring-white/[0.14]"
            />
            <div
              aria-hidden="true"
              className="absolute -right-2 -bottom-2 w-8 h-8 rounded-full bg-gradient-to-br from-[#008080] to-[#059669] text-white ring-[3px] ring-white dark:ring-[#1C1C1E] shadow-[0_6px_14px_rgba(0,128,128,0.38)] flex items-center justify-center apk-gentle-pulse"
            >
              <ArrowUp className="w-4 h-4" strokeWidth={2.75} />
            </div>
          </div>
        </div>

        {/* Title & Concise Notification Copy */}
        <div className="relative space-y-2">
          <h3 className="text-[20px] font-bold text-[#1C1C1E] dark:text-white tracking-tight text-balance">
            Đã có phiên bản mới!
          </h3>
          <p className="text-[13.5px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-[32ch] mx-auto">
            Phiên bản mới đã sẵn sàng. Hãy cập nhật để trải nghiệm những cải tiến mới nhất.
          </p>
        </div>

        {/* Visual Version Comparison Card */}
        <div className="relative rounded-2xl bg-[#F4F6F8] dark:bg-[#2C2C2E] border border-black/[0.05] dark:border-white/[0.08] p-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Installed Version */}
          <div className="min-w-0 text-left space-y-1">
            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Smartphone className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              <span className="truncate">Hiện tại</span>
            </div>
            <div className="font-mono font-semibold text-[14px] text-slate-800 dark:text-slate-100 tabular-nums truncate">
              v{installedVersion.versionName}
            </div>
            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
              Build {installedVersion.versionCode}
            </div>
          </div>

          {/* Upgrade Direction Indicator */}
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.1] shadow-sm flex items-center justify-center text-[#008080] dark:text-[#5EEAD4] shrink-0"
          >
            <ArrowRight className="w-4 h-4" strokeWidth={2.4} />
          </div>

          {/* Latest Version */}
          <div className="min-w-0 text-right space-y-1">
            <div className="inline-flex items-center justify-end gap-1 text-[11px] font-semibold text-[#007070] dark:text-[#5EEAD4] w-full">
              <span className="truncate">Phiên bản mới</span>
              <PackageCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
            </div>
            <div className="font-mono font-bold text-[15px] text-[#007070] dark:text-[#5EEAD4] tabular-nums truncate">
              v{remoteVer}
            </div>
            <div className="font-mono font-medium text-[11px] text-[#008080]/85 dark:text-[#5EEAD4]/85 tabular-nums truncate">
              Build {remoteBuild}
            </div>
          </div>
        </div>
      </div>
    </AppPopup>
  );
};
