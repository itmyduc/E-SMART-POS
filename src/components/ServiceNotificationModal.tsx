import React from 'react';
import { IconCheck, IconClose, IconInfo, IconShield } from './AppIcons';
import { BrandMark } from './BrandLogo';
import { TOS_VERSION, TOS_RELEASE_EDITION } from './TermsOfServiceView';
import { AppPopup } from './ui/AppPopup';

interface ServiceNotificationModalProps {
  isOpen: boolean;
  isMandatory: boolean;
  onClose: () => void;
  onOpenTerms: () => void;
  onAgree: () => void;
}

export const ServiceNotificationModal: React.FC<ServiceNotificationModalProps> = ({
  isOpen,
  isMandatory,
  onClose,
  onOpenTerms,
  onAgree,
}) => {
  return (
    <AppPopup
      isOpen={isOpen}
      onClose={onClose}
      variant="center"
      size="lg"
      zIndexClass="z-50"
      ariaLabel="E-SMART POS – Thông báo dịch vụ"
      dismissible={!isMandatory}
      enableHistoryBack={!isMandatory}
      customHeader={
        <div className="relative px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 sm:pb-4 bg-gradient-to-r from-[#0A4D9E]/10 via-[#0284C7]/10 to-[#00A1A8]/10 dark:from-[#0A4D9E]/30 dark:via-[#0284C7]/20 dark:to-[#00A1A8]/20 border-b border-black/[0.06] dark:border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-[16px] bg-gradient-to-br from-[#0A4D9E] to-[#0284C7] flex items-center justify-center text-white shadow-[0_6px_20px_rgba(10,77,158,0.28)] shrink-0">
              <BrandMark size={30} label="E-SMART POS" className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-[#0A4D9E] dark:text-[#38BDF8] font-semibold tabular-nums">
                <span>{TOS_RELEASE_EDITION}</span>
                <span aria-hidden="true" className="opacity-50">·</span>
                <span className="text-[#6E6E73] dark:text-[#AEAEB2] font-medium">
                  v{TOS_VERSION}
                </span>
              </div>
              <h3 className="mt-0.5 text-[15px] sm:text-[18px] font-bold text-[#1C1C1E] dark:text-white tracking-tight leading-snug">
                E-SMART POS – Thông báo dịch vụ
              </h3>
            </div>
          </div>

          {!isMandatory && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-full bg-black/[0.05] dark:bg-white/[0.1] hover:bg-black/[0.1] dark:hover:bg-white/[0.16] flex items-center justify-center text-[#3A3A3C] dark:text-[#D1D1D6] transition-colors shrink-0"
              aria-label="Đóng thông báo"
            >
              <IconClose className="w-4 h-4" />
            </button>
          )}
        </div>
      }
      footer={
        <div className="flex flex-col sm:flex-row items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenTerms}
            className="w-full sm:w-1/2 min-h-[46px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#2C2C2E] hover:bg-black/[0.04] dark:hover:bg-white/10 text-[#0A4D9E] dark:text-[#38BDF8] border border-[#0A4D9E]/25 dark:border-[#38BDF8]/30 font-semibold text-[14px] transition-all flex items-center justify-center gap-2"
          >
            <IconShield className="w-4 h-4" />
            <span>Đọc điều khoản</span>
          </button>

          <button
            type="button"
            onClick={onAgree}
            className="w-full sm:w-1/2 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0A4D9E] hover:bg-[#083E80] text-white font-semibold text-[14px] shadow-[0_4px_14px_rgba(10,77,158,0.28)] transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <IconCheck className="w-4 h-4" />
            <span>Đồng ý và tiếp tục</span>
          </button>
        </div>
      }
    >
      <div className="p-5 sm:p-6 space-y-3.5 text-[14px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
        <div className="p-4 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.04] dark:border-white/[0.06] space-y-2.5">
          <p className="font-bold text-[#0A4D9E] dark:text-[#38BDF8] text-[15px]">
            E-SMART POS được phát hành hoàn toàn MIỄN PHÍ và PHI LỢI NHUẬN.
          </p>
          <p>
            Ứng dụng được xây dựng nhằm hỗ trợ người dùng quản lý và xử lý hóa đơn một cách thuận tiện, minh bạch và hiệu quả.
          </p>
          <p>
            Chúng tôi cam kết duy trì định hướng cung cấp ứng dụng miễn phí, không thu phí sử dụng các tính năng miễn phí được công bố.
          </p>
        </div>

        <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/70 dark:border-amber-900/40 text-amber-900 dark:text-amber-200 text-[13px]">
          <IconInfo className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            Vui lòng đọc và xác nhận Điều khoản dịch vụ trước khi tiếp tục sử dụng ứng dụng.
          </span>
        </div>
      </div>
    </AppPopup>
  );
};
