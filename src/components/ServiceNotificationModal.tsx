import React from 'react';
import { IconCheck, IconClose, IconInfo, IconShield } from './AppIcons';
import { BrandMark } from './BrandLogo';
import { TOS_VERSION, TOS_RELEASE_EDITION } from './TermsOfServiceView';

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
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-5 bg-black/50 backdrop-blur-md animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className="relative w-full max-w-lg rounded-[24px] bg-white dark:bg-[#1C1C1E] shadow-[0_24px_64px_rgba(0,0,0,0.28)] border border-black/[0.08] dark:border-white/[0.12] overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header with Xanh SM gradient accent */}
        <div className="relative px-6 pt-6 pb-4 bg-gradient-to-r from-[#0A4D9E]/10 via-[#0284C7]/10 to-[#00A1A8]/10 dark:from-[#0A4D9E]/30 dark:via-[#0284C7]/20 dark:to-[#00A1A8]/20 border-b border-black/[0.06] dark:border-white/[0.08] flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-[14px] bg-gradient-to-br from-[#0A4D9E] to-[#0284C7] flex items-center justify-center text-white shadow-[0_6px_20px_rgba(10,77,158,0.3)] shrink-0">
              <BrandMark size={32} label="E-SMART POS" className="w-8 h-8 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#0A4D9E]/10 dark:bg-[#38BDF8]/20 text-[#0A4D9E] dark:text-[#38BDF8] tabular-nums">
                  {TOS_RELEASE_EDITION}
                </span>
                <span className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums">
                  v{TOS_VERSION}
                </span>
              </div>
              <h3
                id="modal-title"
                className="mt-1 text-[17px] sm:text-[18px] font-bold text-[#1C1C1E] dark:text-white tracking-tight"
              >
                E-SMART POS – THÔNG BÁO DỊCH VỤ
              </h3>
            </div>
          </div>

          {!isMandatory && (
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 flex items-center justify-center text-[#3A3A3C] dark:text-[#D1D1D6] transition-colors"
              aria-label="Đóng thông báo"
            >
              <IconClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Content body */}
        <div className="p-6 overflow-y-auto space-y-4 text-[14px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
          <div className="p-4 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.04] dark:border-white/[0.06] space-y-3">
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

          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 text-amber-900 dark:text-amber-200 text-[13px]">
            <IconInfo className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Vui lòng đọc và xác nhận Điều khoản dịch vụ trước khi tiếp tục sử dụng ứng dụng.
            </span>
          </div>
        </div>

        {/* Action buttons */}
        <div className="p-5 bg-[#F9F9FB] dark:bg-[#1C1C1E] border-t border-black/[0.06] dark:border-white/[0.08] flex flex-col sm:flex-row items-center gap-3">
          <button
            type="button"
            onClick={onOpenTerms}
            className="w-full sm:w-1/2 min-h-[46px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#2C2C2E] hover:bg-black/5 dark:hover:bg-white/10 text-[#0A4D9E] dark:text-[#38BDF8] border border-[#0A4D9E]/30 dark:border-[#38BDF8]/30 font-semibold text-[14px] transition-all flex items-center justify-center gap-2"
          >
            <IconShield className="w-4 h-4" />
            <span>Đọc điều khoản</span>
          </button>

          <button
            type="button"
            onClick={onAgree}
            className="w-full sm:w-1/2 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0A4D9E] hover:bg-[#083E80] text-white font-semibold text-[14px] shadow-[0_4px_14px_rgba(10,77,158,0.25)] transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
          >
            <IconCheck className="w-4 h-4" />
            <span>Đồng ý và tiếp tục</span>
          </button>
        </div>
      </div>
    </div>
  );
};
