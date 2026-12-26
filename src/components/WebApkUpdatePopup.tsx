import React from 'react';
import { Download, RefreshCw, Sparkles } from 'lucide-react';
import { useWebApkUpdater } from '../utils/webApkUpdater';
import { AppPopup } from './ui/AppPopup';

export const WebApkUpdatePopup: React.FC = () => {
  const updater = useWebApkUpdater();

  if (
    updater.isNativeApk ||
    !updater.updateAvailable ||
    updater.dismissedBanner
  ) {
    return null;
  }

  const currentVer = updater.currentVersion;
  const serverVer =
    updater.serverVersion ||
    updater.webUpdate.webapk.server ||
    updater.webUpdate.pwa.server;

  const currentVersionLabel = `v${currentVer.versionName} · b${currentVer.buildNumber}`;
  const newVersionLabel = serverVer
    ? `v${serverVer.versionName} · b${serverVer.buildNumber}`
    : 'Bản mới';

  return (
    <AppPopup
      isOpen={true}
      onClose={updater.dismissBanner}
      variant="center"
      surface="glass"
      size="sm"
      zIndexClass="z-[90]"
      ariaLabel="Đã có phiên bản mới ứng dụng WebAPK / PWA"
      hideHeader
      dismissible={!updater.isUpdating}
      enableHistoryBack={true}
      containerClassName="bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl border-white/80 dark:border-white/[0.14]"
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={updater.isUpdating}
            onClick={updater.dismissBanner}
            className="min-h-[46px] rounded-2xl border border-slate-200/90 dark:border-white/[0.12] bg-slate-100/90 dark:bg-white/[0.08] hover:bg-slate-200/80 dark:hover:bg-white/[0.14] text-sm font-semibold text-slate-800 dark:text-white inline-flex items-center justify-center transition-all active:scale-[0.98]"
          >
            Để sau
          </button>
          <button
            type="button"
            disabled={updater.isUpdating}
            onClick={() => void updater.applyUpdate()}
            className="min-h-[46px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(0,128,128,0.28)] transition-all active:scale-[0.98]"
          >
            {updater.isUpdating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                <span>Đang cập nhật...</span>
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
      <div className="p-5 sm:p-6 text-center space-y-4">
        {/* Icon */}
        <div className="flex justify-center pt-1">
          <div className="w-16 h-16 rounded-[22px] bg-gradient-to-br from-[#008080] to-[#0284C7] text-white flex items-center justify-center shadow-[0_10px_28px_rgba(0,128,128,0.32)] apk-gentle-pulse relative">
            <Sparkles className="w-8 h-8" strokeWidth={2} />
          </div>
        </div>

        {/* Title & Description */}
        <div className="space-y-1.5">
          <h3 className="text-[18px] font-bold text-[#1C1C1E] dark:text-white tracking-tight">
            ĐÃ CÓ PHIÊN BẢN MỚI!
          </h3>
          <p className="text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed px-1">
            Phiên bản mới đã sẵn sàng. Hãy cập nhật để trải nghiệm những tính năng mới nhất và cải thiện hiệu suất ứng dụng.
          </p>
        </div>

        {/* Version Chips */}
        <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.04] dark:border-white/[0.06] p-3.5 flex items-center justify-between text-xs">
          <div className="text-left min-w-0">
            <span className="text-slate-500 dark:text-slate-400 block text-[10.5px] uppercase font-medium">
              Hiện tại
            </span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              {currentVersionLabel}
            </span>
          </div>
          <div className="w-px h-6 bg-black/10 dark:bg-white/10 shrink-0 mx-2" />
          <div className="text-right min-w-0">
            <span className="text-[#008080] dark:text-[#5EEAD4] block text-[10.5px] uppercase font-bold">
              Mới nhất
            </span>
            <span className="font-mono font-bold text-[#007070] dark:text-[#5EEAD4]">
              {newVersionLabel}
            </span>
          </div>
        </div>
      </div>
    </AppPopup>
  );
};
