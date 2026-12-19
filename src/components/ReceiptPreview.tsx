import React, { useEffect, useState } from 'react';
import { DriverProfile, PaperWidth, ReceiptData } from '../types/receipt';
import {
  PaymentQrProfile,
  formatAccountDisplay,
  generateVietQRDataUrl,
  parseVndAmount,
} from '../utils/vietqr';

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
        {/* Authentic Xanh SM SVG Wordmark */}
        <div className="flex justify-center mb-2">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="110"
            height="32"
            viewBox="0 0 110 32"
            aria-label="Xanh SM"
          >
            <path
              d="M88.7 25.2c1.2.9 2.9 1.5 4.1 1.5s1-.3 1-.6c0-.4-.5-.5-1.5-.8-2.4-.6-4.5-1.5-4.5-3.8s1.6-3.5 4.5-3.5 3.2.4 4.8 1.5L95.5 22c-1.3-.8-2.2-1.1-3.3-1.1s-1 .2-1 .6.4.7 1.6.9c2.6.6 4.4 1.6 4.4 3.7s-1.4 3.5-4.4 3.5-4.1-.7-5.8-2l1.6-2.5ZM110 18.5v10.9h-3.3v-5.9l-2.4 3.8h-.2l-2.4-3.8v5.9h-3.4V18.5h3.4l2.5 3.9 2.5-3.9z"
              fill="#FFCA00"
              className="print:fill-black"
            />
            <path
              d="M0 9.4v.1c1 .2 2.3.7 3.8 1.9 2.8 2.3 4.7 7.7 7 13.3h7.7s-3-7.2-4.1-9.7c-1.3-3.2-3.7-5.6-8.1-5.6z"
              fill="#2DCCD3"
              className="print:fill-black"
            />
            <path
              d="M15.5 29.3c4.8 0 7.4-4.7 12.3-12.4 2.4-3.8 4-6.5 5.6-8.5 1.9-2.5 5.1-4.7 9.9-6.1v-.1h-9.6c-4.1 0-8 2-10.1 5.3-3 4.7-4.2 6.6-6.6 10.3-1.5 2.3-3.5 3.8-6.5 3.8H5.1c3.7.8 4.8 7.6 10.4 7.6Z"
              fill="#2DCCD3"
              className="print:fill-black"
            />
            <path
              d="M25.5 7.8c-3.4 5.3-4.7 7.4-7.4 11.6-1.6 2.6-3.9 4.3-7.3 4.3H7.9c-.8-1-1.7-1.7-2.8-2h5.4c3 0 5-1.6 6.5-3.8 2.4-3.7 3.6-5.6 6.6-10.3 1.7-2.7 4.5-4.6 8-5.1 0 0-3.4 1.2-6.1 5.3"
              fill="#FFCA00"
              className="print:fill-black"
            />
            <path
              d="M39.5 26.6c-.4.2-1 .4-1.8.4-1.3 0-3.1-.9-3.1-3s1-3.2 3-3.2 3 1.3 3 1.3l1.5-2.3c-.7-.6-2.5-1.7-4.6-1.7-3.8 0-6.2 2.9-6.2 5.8 0 4.2 3.4 5.8 6.2 5.8s4.2-1 4.6-1.5V24h-2.6zM77.1 18.5l3.7 5.8v-5.8h3.3v10.8h-3.3l-3.7-5.8v5.8h-3.3V18.5zM54.2 18.5h3.1v10.8h-3.1z"
              fill="#2DCCD3"
              className="print:fill-black"
            />
            <path
              d="M56.7 22.7h5V25h-5zM56.7 18.5h5.6V21h-5.6zM56.7 26.9h5.8v2.5h-5.8zM63.8 18.5h3.1v10.8h-3.1z"
              fill="#2DCCD3"
              className="print:fill-black"
            />
            <path
              d="M66.3 22.7h5V25h-5zM66.3 18.5h5.6V21h-5.6zM66.3 26.9h5.8v2.5h-5.8zM47.9 26.4h-1.7v2.9h-2.9V18.5h4.9c3.4 0 4.7 2.3 4.7 4.1s-1.1 2.8-2.1 3.4l2.1 3.3h-3.1zm0-5.6h-1.7v3.5H48c1.2 0 2-.7 2-1.7s-.8-1.7-2.1-1.7ZM37.9 23.5h4.2v2.1h-4.2z"
              fill="#2DCCD3"
              className="print:fill-black"
            />
          </svg>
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
