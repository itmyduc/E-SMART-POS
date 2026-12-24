import React, { useState } from 'react';
import { IconDevice, IconDownload, IconShare } from './AppIcons';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AppPopup } from './ui/AppPopup';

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
        title={isInstallable ? 'Cài đặt WebAPK E-SMART POS' : 'Cài ứng dụng / APK'}
        aria-label={isInstallable ? 'Cài đặt WebAPK E-SMART POS' : 'Cài ứng dụng hoặc APK'}
        className="min-h-[36px] sm:min-h-[40px] flex items-center gap-1.5 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
      >
        <IconDownload className="w-4 h-4" />
        <span className="hidden sm:inline">
          {isInstallable ? 'Cài WebAPK' : 'Cài APK'}
        </span>
      </button>

      <AppPopup
        isOpen={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        variant="sheet"
        size="sm"
        title="Cài đặt trên iPhone / iPad"
        subtitle="Ghim vào Màn hình chính (WebAPK)"
        icon={<IconDevice className="w-4 h-4" />}
        iconTone="brand"
        footer={
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="w-full min-h-[46px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold transition-colors active:scale-[0.98]"
          >
            Đã hiểu
          </button>
        }
      >
        <div className="p-5 space-y-3 text-sm text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
          <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.05] dark:border-white/[0.08] p-3.5 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#008080] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                Chạm vào nút{' '}
                <strong className="inline-flex items-center gap-1 text-[#1C1C1E] dark:text-white">
                  Chia sẻ <IconShare className="w-3.5 h-3.5 inline" />
                </strong>{' '}
                trên thanh công cụ Safari.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#008080] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                Cuộn xuống và chọn{' '}
                <strong className="text-[#1C1C1E] dark:text-white">
                  Thêm vào Màn hình chính
                </strong>
                .
              </span>
            </div>
          </div>
        </div>
      </AppPopup>
    </>
  );
};
