import React, { useEffect, useRef, useState } from 'react';
import {
  IconCheck,
  IconCopy,
  IconEdit,
  IconExpand,
  IconPrinter,
  IconQrCode,
  IconRestore,
  IconSuccess,
  IconUpload,
} from './AppIcons';
import { DriverProfile, PaperWidth, ReceiptData } from '../types/receipt';
import {
  DEFAULT_PAYMENT_PROFILE,
  DEFAULT_PAYMENT_QR_IMAGE,
  PaymentQrProfile,
  VIETNAM_BANKS,
  formatAccountDisplay,
  generateVietQRDataUrl,
  parseVndAmount,
} from '../utils/vietqr';
import { launchRawBTIntent } from '../utils/thermalPrinter';
import { useAppNotify } from './ui/AppNotificationProvider';
import { AppPopup } from './ui/AppPopup';

interface PaymentQrPanelProps {
  paymentProfile: PaymentQrProfile;
  driverProfile: DriverProfile;
  receipt: ReceiptData;
  paperWidth: PaperWidth;
  onUpdatePaymentProfile: (next: PaymentQrProfile) => void;
}

type QrViewMode = 'saved-image' | 'dynamic-amount';

export const PaymentQrPanel: React.FC<PaymentQrPanelProps> = ({
  paymentProfile,
  driverProfile,
  receipt,
  paperWidth,
  onUpdatePaymentProfile,
}) => {
  const notify = useAppNotify();
  const [viewMode, setViewMode] = useState<QrViewMode>('saved-image');
  const [customAmount, setCustomAmount] = useState<string>(() => {
    const parsed = parseVndAmount(receipt.total_pay_display);
    return parsed > 0 ? String(parsed) : '';
  });
  const [customNote, setCustomNote] = useState<string>(() =>
    receipt.order_id && receipt.order_id !== '---'
      ? `TT ${receipt.order_id}`
      : 'Thanh toan cuoc xe'
  );
  const [dynamicQrUrl, setDynamicQrUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isEditingBank, setIsEditingBank] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const parsed = parseVndAmount(receipt.total_pay_display);
    if (parsed > 0) {
      setCustomAmount(String(parsed));
    }
    if (receipt.order_id && receipt.order_id !== '---') {
      setCustomNote(`TT ${receipt.order_id}`);
    }
  }, [receipt.id, receipt.total_pay_display, receipt.order_id]);

  useEffect(() => {
    let cancelled = false;
    const numericAmount = Number(customAmount.replace(/\D/g, '')) || 0;
    generateVietQRDataUrl(
      {
        bankBin: paymentProfile.bankBin,
        accountNumber: paymentProfile.accountNumber,
        amount: numericAmount,
        note: customNote,
      },
      360
    )
      .then((url) => {
        if (!cancelled) setDynamicQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDynamicQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [
    paymentProfile.bankBin,
    paymentProfile.accountNumber,
    customAmount,
    customNote,
  ]);

  const handleCopyAccount = async () => {
    try {
      await navigator.clipboard.writeText(
        paymentProfile.accountNumber.replace(/\s+/g, '')
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      notify.success('Đã sao chép số tài khoản nhận tiền.', {
        title: 'Đã sao chép!',
        icon: <IconCopy className="w-5 h-5" />,
        iconTone: 'brand',
        dedupeKey: 'vietqr-copy-account',
      });
    } catch {
      void notify.error(
        'Không thể sao chép tự động, vui lòng chép số tài khoản thủ công.',
        { title: 'Không thể sao chép', dedupeKey: 'vietqr-copy-error' }
      );
    }
  };

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (result) {
        onUpdatePaymentProfile({
          ...paymentProfile,
          customQrImageUrl: result,
        });
        setViewMode('saved-image');
        notify.success('Đã cập nhật ảnh QR thanh toán của bạn.', {
          title: 'Cập nhật thành công!',
          icon: <IconSuccess className="w-5 h-5" />,
          dedupeKey: 'vietqr-upload-image',
        });
      }
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetDefaultQr = () => {
    onUpdatePaymentProfile(DEFAULT_PAYMENT_PROFILE);
    setViewMode('saved-image');
    notify.success('Đã khôi phục thẻ QR Techcombank mặc định.', {
      title: 'Khôi phục thành công!',
      icon: <IconRestore className="w-5 h-5" />,
      iconTone: 'brand',
      dedupeKey: 'vietqr-reset-default',
    });
  };

  const handleUseReceiptAmount = () => {
    const parsed = parseVndAmount(receipt.total_pay_display);
    setCustomAmount(parsed > 0 ? String(parsed) : '');
    setCustomNote(
      receipt.order_id && receipt.order_id !== '---'
        ? `TT ${receipt.order_id}`
        : 'Thanh toan cuoc xe'
    );
    setViewMode('dynamic-amount');
  };

  const handlePrintWithQr = async () => {
    if (!paymentProfile.includeQrOnReceipt) {
      onUpdatePaymentProfile({
        ...paymentProfile,
        includeQrOnReceipt: true,
      });
    }
    try {
      await launchRawBTIntent(
        receipt,
        driverProfile,
        paperWidth,
        paymentProfile
      );
      notify.success('Đã gửi biên lai kèm mã QR thanh toán tới RawBT.', {
        title: 'Đã gửi lệnh in!',
        icon: <IconPrinter className="w-5 h-5" />,
        iconTone: 'brand',
        dedupeKey: 'vietqr-print-rawbt',
      });
    } catch {
      window.print();
    }
  };

  const numericAmount = Number(customAmount.replace(/\D/g, '')) || 0;
  const formattedAmount =
    numericAmount > 0 ? `${numericAmount.toLocaleString('vi-VN')}đ` : 'Tự nhập';

  const activeQrSrc =
    viewMode === 'saved-image' && paymentProfile.customQrImageUrl
      ? paymentProfile.customQrImageUrl
      : dynamicQrUrl;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadQrImage}
        className="hidden"
      />

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setViewMode('saved-image')}
              className={`min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors px-2 sm:px-3 ${
                viewMode === 'saved-image'
                  ? 'bg-white text-[#007070] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <IconQrCode active={viewMode === 'saved-image'} className="w-4 h-4" />
              <span className="truncate">Ảnh QR</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('dynamic-amount')}
              className={`min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors px-2 sm:px-3 ${
                viewMode === 'dynamic-amount'
                  ? 'bg-white text-[#007070] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="truncate">VietQR số tiền</span>
            </button>
          </div>

      {/* Main QR Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              QR thanh toán
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {paymentProfile.bankName} · {paymentProfile.accountHolder}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsFullscreen(true)}
            title="Phóng to QR"
            aria-label="Phóng to QR"
            className="min-h-[40px] px-2.5 sm:px-3 flex items-center gap-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
          >
            <IconExpand className="w-4 h-4" />
            <span className="hidden sm:inline">Phóng to</span>
          </button>
        </div>

        {/* Dynamic Amount Controls */}
        {viewMode === 'dynamic-amount' && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">
                Tạo VietQR theo số tiền
              </span>
              {parseVndAmount(receipt.total_pay_display) > 0 && (
                <button
                  type="button"
                  onClick={handleUseReceiptAmount}
                  className="text-xs font-semibold text-[#008080] hover:underline whitespace-nowrap"
                >
                  Dùng số tiền ({receipt.total_pay_display})
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Số tiền (VNĐ)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  placeholder="Ví dụ: 150000"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Nội dung chuyển khoản
                </label>
                <input
                  type="text"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Thanh toan cuoc xe"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                />
              </div>
            </div>
          </div>
        )}

        {/* QR Presentation Area */}
        <div className="rounded-2xl bg-[#FAF8F2] border border-slate-200/80 p-4 flex flex-col items-center text-center">
          <div className="text-xs font-medium text-slate-500">
            Quét mã để chuyển tiền đến
          </div>
          <div className="text-base font-bold text-slate-900 mt-0.5 tracking-wide">
            {paymentProfile.accountHolder}
          </div>
          <div className="flex items-center justify-center gap-2 mt-1">
            <span className="text-sm font-semibold text-slate-800 tabular-nums">
              {formatAccountDisplay(paymentProfile.accountNumber)}
            </span>
            <button
              type="button"
              onClick={handleCopyAccount}
              aria-label="Sao chép số tài khoản"
              className="min-h-[32px] px-2 flex items-center gap-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <IconCheck className="w-3.5 h-3.5 text-[#008080]" />
                  <span>Đã chép</span>
                </>
              ) : (
                <>
                  <IconCopy className="w-3.5 h-3.5" />
                  <span>Chép</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-3 w-full max-w-[260px] rounded-2xl bg-white p-3 shadow-sm border border-slate-200/70">
            {activeQrSrc ? (
              <img
                src={activeQrSrc}
                alt={`Mã QR ${paymentProfile.bankName} - ${paymentProfile.accountHolder}`}
                referrerPolicy="no-referrer"
                className="w-full h-auto rounded-lg object-contain mx-auto max-h-[320px]"
              />
            ) : (
              <div className="h-[220px] flex items-center justify-center text-xs text-slate-400">
                Đang tạo mã VietQR...
              </div>
            )}

            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>{paymentProfile.bankName}</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {viewMode === 'dynamic-amount' ? formattedAmount : 'VietQR 24/7'}
              </span>
            </div>
          </div>
        </div>

        {/* Receipt Integration Toggle */}
        <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3 cursor-pointer">
          <div className="min-w-0">
            <div className="text-sm font-medium text-slate-900 truncate">
              In kèm QR cuối hóa đơn
            </div>
            <div className="text-xs text-slate-500 mt-0.5 truncate">
              Tự chèn VietQR theo số tiền
            </div>
          </div>
          <input
            type="checkbox"
            checked={paymentProfile.includeQrOnReceipt}
            onChange={(e) =>
              onUpdatePaymentProfile({
                ...paymentProfile,
                includeQrOnReceipt: e.target.checked,
              })
            }
            className="w-5 h-5 accent-[#008080] rounded shrink-0 cursor-pointer"
          />
        </label>

        {/* Actions */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Đổi ảnh QR"
            className="min-h-[44px] min-w-0 flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-[11px] sm:text-xs font-medium transition-colors px-2"
          >
            <IconUpload className="w-4 h-4 text-[#008080]" />
            <span className="truncate">Đổi ảnh</span>
          </button>

          <button
            type="button"
            onClick={() => setIsEditingBank((v) => !v)}
            title="Sửa tài khoản"
            className="min-h-[44px] min-w-0 flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-[11px] sm:text-xs font-medium transition-colors px-2"
          >
            <IconEdit className="w-3.5 h-3.5 text-slate-600" />
            <span className="truncate">Sửa TK</span>
          </button>

          <button
            type="button"
            onClick={handlePrintWithQr}
            title="In hóa đơn kèm QR"
            className="min-h-[44px] min-w-0 flex items-center justify-center gap-1 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-[11px] sm:text-xs font-semibold transition-colors px-2"
          >
            <IconPrinter className="w-4 h-4" />
            <span className="truncate">In kèm QR</span>
          </button>
        </div>

        {/* Editable Bank Profile */}
        {isEditingBank && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Thông tin tài khoản nhận tiền VietQR
              </span>
              {paymentProfile.customQrImageUrl !== DEFAULT_PAYMENT_QR_IMAGE && (
                <button
                  type="button"
                  onClick={handleResetDefaultQr}
                  className="flex items-center gap-1 text-xs text-[#008080] hover:underline"
                >
                  <IconRestore className="w-3 h-3" />
                  <span>Khôi phục ảnh mặc định</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Ngân hàng
                </label>
                <select
                  value={paymentProfile.bankBin}
                  onChange={(e) => {
                    const selected = VIETNAM_BANKS.find(
                      (b) => b.bin === e.target.value
                    );
                    if (selected) {
                      onUpdatePaymentProfile({
                        ...paymentProfile,
                        bankBin: selected.bin,
                        bankName: selected.name,
                      });
                    }
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                >
                  {VIETNAM_BANKS.map((bank) => (
                    <option key={bank.bin} value={bank.bin}>
                      {bank.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Số tài khoản
                </label>
                <input
                  type="text"
                  value={paymentProfile.accountNumber}
                  onChange={(e) =>
                    onUpdatePaymentProfile({
                      ...paymentProfile,
                      accountNumber: e.target.value,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Tên chủ tài khoản
                </label>
                <input
                  type="text"
                  value={paymentProfile.accountHolder}
                  onChange={(e) =>
                    onUpdatePaymentProfile({
                      ...paymentProfile,
                      accountHolder: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen High-Contrast Scan Modal for Passengers */}
      <AppPopup
        isOpen={isFullscreen}
        onClose={() => setIsFullscreen(false)}
        variant="center"
        size="sm"
        title={paymentProfile.accountHolder}
        subtitle={`${paymentProfile.bankName} · ${formatAccountDisplay(paymentProfile.accountNumber)}`}
        icon={<IconQrCode className="w-4 h-4" />}
        iconTone="brand"
        footer={
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            className="w-full min-h-[46px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors active:scale-[0.98]"
          >
            Đóng
          </button>
        }
      >
        <div className="p-5 text-center space-y-3">
          {activeQrSrc && (
            <div className="rounded-2xl bg-white p-3 border border-black/[0.06] shadow-xs inline-block w-full">
              <img
                src={activeQrSrc}
                alt="QR thanh toán toàn màn hình"
                referrerPolicy="no-referrer"
                className="w-full max-h-[56dvh] object-contain rounded-xl mx-auto"
              />
            </div>
          )}

          {viewMode === 'dynamic-amount' && numericAmount > 0 && (
            <div className="rounded-xl bg-teal-50/90 dark:bg-teal-500/15 border border-teal-200/80 dark:border-teal-500/30 py-2 px-3 text-base font-bold text-[#007070] dark:text-[#5EEAD4] tabular-nums">
              Số tiền: {formattedAmount}
            </div>
          )}

          <p className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
            Đưa mã VietQR này cho hành khách quét thanh toán 24/7
          </p>
        </div>
      </AppPopup>
    </div>
  );
};
