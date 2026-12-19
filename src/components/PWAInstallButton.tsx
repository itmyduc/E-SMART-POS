import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onOpenInstallTab?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onOpenInstallTab,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    onOpenInstallTab?.();
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="min-h-[38px] sm:min-h-[40px] flex items-center gap-1.5 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
        <span className="sm:hidden">Cài App</span>
        <span className="hidden sm:inline">Cài App / APK</span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-3">
            <h3 className="text-base font-semibold text-slate-900">
              Cài đặt trên iPhone / iPad
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              1. Chạm vào nút <strong>Chia sẻ (Share)</strong> trên thanh công cụ Safari.
              <br />
              2. Cuộn xuống và chọn <strong>Thêm vào Màn hình chính</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </>
  );
};
