import React, { useEffect, useState } from 'react';
import { DriverProfile, PaperWidth, ReceiptData } from '../types/receipt';
import {
  PaymentQrProfile,
  formatAccountDisplay,
  generateVietQRDataUrl,
  parseVndAmount,
} from '../utils/vietqr';
import { ThermalBrandLogo } from './BrandLogo';

interface ReceiptPreviewProps {
  receipt: ReceiptData;
  profile: DriverProfile;
  paperWidth: PaperWidth;
  paymentProfile?: PaymentQrProfile;
}

export const ReceiptPreview: React.FC<ReceiptPreviewProps> = ({
  receipt,
  profile,
  paperWidth,
  paymentProfile,
}) => {
  const widthClass =
    paperWidth === '80mm'
      ? 'w-full max-w-[300px]'
      : 'w-full max-w-[232px]';
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    if (!paymentProfile?.includeQrOnReceipt) {
      setQrUrl('');
      return;
    }
    let cancelled = false;
    const amountNum = parseVndAmount(receipt.total_pay_display);
    generateVietQRDataUrl(
      {
        bankBin: paymentProfile.bankBin,
        accountNumber: paymentProfile.accountNumber,
        amount: amountNum,
        note:
          receipt.order_id && receipt.order_id !== '---'
            ? `TT ${receipt.order_id}`
            : 'Thanh toan cuoc xe',
      },
      220
    )
      .then((url) => {
        if (!cancelled) setQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [
    paymentProfile?.includeQrOnReceipt,
    paymentProfile?.bankBin,
    paymentProfile?.accountNumber,
    receipt.total_pay_display,
    receipt.order_id,
  ]);

  return (
    <div className="flex flex-col items-center">
      {/* Thermal paper card */}
      <div
        id="printable-receipt"
        data-paper-width={paperWidth}
        className={`${widthClass} bg-white text-black px-3 py-4 shadow-sm border border-slate-200 font-receipt leading-[1.35] text-[11px] select-text print:shadow-none print:border-none print:m-0 print:p-0`}
      >
        {/* Monochrome V XANH SM Thermal Receipt Logo */}
        <div className="flex justify-center mt-0.5 mb-2.5">
          <ThermalBrandLogo paperWidth={paperWidth} />
        </div>

        {/* Company Header */}
        <div className="text-center mb-2">
          <div className="font-bold text-[10px] uppercase leading-[1.4]">
            {profile.companyName}
          </div>
          <div className="text-[9.5px] text-neutral-800 mt-0.5">
            Hotline: {profile.hotline} | Email: {profile.email}
          </div>
        </div>

        <div className="border-b-2 border-dotted border-black my-2" />

        {/* Driver & Vehicle */}
        <div className="space-y-1 text-[10px]">
          <div className="flex justify-between gap-2">
            <span className="text-left">Driver name/Tài xế</span>
            <span className="text-right font-medium break-words">
              {receipt.driver_name || '---'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-left">Plate number/Biển số xe</span>
            <span className="text-right font-medium tabular-nums">
              {receipt.vehicle_license_plate || '---'}
            </span>
          </div>
        </div>

        <div className="border-b-2 border-dotted border-black my-2" />

        {/* Date & Order ID */}
        <div className="space-y-1 text-[10px]">
          <div className="flex justify-between gap-2">
            <span className="text-left">Date time/Ngày in</span>
            <span className="text-right tabular-nums">{receipt.printed_at}</span>
          </div>
          <div>
            <div className="text-left">Mã chuyến đi</div>
            <div className="text-left break-all leading-[1.25] mt-0.5 font-medium">
              {receipt.order_id || '---'}
            </div>
          </div>
        </div>

        <div className="border-b-2 border-dotted border-black my-2" />

        {/* Pickup & Dropoff */}
        <div className="space-y-1.5 text-[10px]">
          <div>
            <div className="font-semibold">Pick Up/Điểm đón:</div>
            <div className="break-words leading-[1.25] mt-0.5">
              {receipt.pickup || '---'}
            </div>
          </div>
          <div>
            <div className="font-semibold">Drop Off/Điểm trả:</div>
            <div className="break-words leading-[1.25] mt-0.5">
              {receipt.dropoff || '---'}
            </div>
          </div>
        </div>

        <div className="border-b-2 border-dotted border-black my-2" />

        {/* Fare Breakdown */}
        <div className="space-y-1 text-[10px] tabular-nums">
          <div className="flex justify-between gap-2">
            <span>Distance/Quãng đường</span>
            <span className="text-right">{receipt.distance_display || '0km'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Fee/Phí</span>
            <span className="text-right">{receipt.base_fee_display || '0đ'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Addon fee/Dịch vụ thêm</span>
            <span className="text-right">{receipt.addons_fee_display || '0đ'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Surcharge/Phụ phí</span>
            <span className="text-right">{receipt.surcharge_fee_display || '0đ'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Discount/Giảm giá</span>
            <span className="text-right">{receipt.discount_display || '0đ'}</span>
          </div>
          <div className="flex justify-between gap-2 pt-1.5 text-[12px] font-bold">
            <span>Total/Tổng tiền</span>
            <span className="text-right">{receipt.total_pay_display || '0đ'}</span>
          </div>
        </div>

        <div className="border-b-2 border-dotted border-black my-2" />

        {/* Legal Footer */}
        <div className="text-center text-[9.5px] leading-[1.45] mt-2 uppercase text-neutral-800">
          I AGREE TO PAY THE ABOVE TOTAL AMOUNT ACCORDING TO CARD ISSUER AGREEMENT /
          TÔI ĐỒNG Ý THANH TOÁN TỔNG SỐ TIỀN TRÊN HÓA ĐƠN
          <div className="mt-1 font-semibold">NO REFUND/KHÔNG HOÀN TIỀN</div>
        </div>

        {paymentProfile?.includeQrOnReceipt && qrUrl && (
          <>
            <div className="border-b-2 border-dotted border-black my-2" />
            <div className="text-center pt-1 pb-1 space-y-1">
              <div className="text-[10px] font-bold uppercase">
                Quét mã thanh toán VietQR
              </div>
              <img
                src={qrUrl}
                alt="Mã VietQR thanh toán"
                className="w-[128px] h-[128px] mx-auto"
              />
              <div className="text-[9.5px] font-semibold tabular-nums">
                {paymentProfile.bankName} ·{' '}
                {formatAccountDisplay(paymentProfile.accountNumber)}
              </div>
              <div className="text-[9.5px] uppercase">
                {paymentProfile.accountHolder}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
