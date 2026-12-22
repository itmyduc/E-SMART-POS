import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  IconAiScan,
  IconBrand,
  IconCamera,
  IconCameraOff,
  IconEdit,
  IconError,
  IconFileCode,
  IconFileText,
  IconImagePlus,
  IconLoading,
  IconSuccess,
} from './AppIcons';
import {
  DriverProfile,
  ReceiptData,
  SAMPLE_XANH_SM_JSON,
  formatVietnamDateTime,
  parseXanhSMJson,
} from '../types/receipt';

export type InputMode = 'qr' | 'json' | 'manual';

interface QrInputPanelProps {
  receipt: ReceiptData;
  profile: DriverProfile;
  onApplyReceipt: (next: ReceiptData, switchToPreview?: boolean) => void;
  onUpdateField: <K extends keyof ReceiptData>(field: K, value: ReceiptData[K]) => void;
}

export const QrInputPanel: React.FC<QrInputPanelProps> = ({
  receipt,
  profile,
  onApplyReceipt,
  onUpdateField,
}) => {
  const [mode, setMode] = useState<InputMode>('qr');
  const [jsonText, setJsonText] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isScanningFile, setIsScanningFile] = useState(false);
  const [isAiScanning, setIsAiScanning] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [lastUploadedImage, setLastUploadedImage] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraScannerRef = useRef<Html5Qrcode | null>(null);

  const stopCamera = async () => {
    if (cameraScannerRef.current) {
      try {
        if (cameraScannerRef.current.isScanning) {
          await cameraScannerRef.current.stop();
        }
        await cameraScannerRef.current.clear();
      } catch {
        // Ignore cleanup errors when unmounting
      }
      cameraScannerRef.current = null;
    }
    setIsCameraActive(false);
  };

  useEffect(() => {
    return () => {
      if (cameraScannerRef.current?.isScanning) {
        cameraScannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const handleToggleCamera = async () => {
    setStatusError(null);
    setStatusNotice(null);

    if (isCameraActive) {
      await stopCamera();
      return;
    }

    try {
      setIsCameraActive(true);
      // Wait for container to mount
      await new Promise((r) => setTimeout(r, 80));
      const scanner = new Html5Qrcode('qr-camera-viewfinder');
      cameraScannerRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          try {
            const parsed = parseXanhSMJson(decodedText, 'qr-camera', profile);
            setStatusNotice('Đã quét mã QR.');
            setStatusError(null);
            onApplyReceipt(parsed, true);
            stopCamera();
          } catch (err) {
            setStatusError(
              err instanceof Error
                ? err.message
                : 'Mã QR không đúng định dạng.'
            );
          }
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch {
      setIsCameraActive(false);
      setStatusError(
        'Không mở được camera. Hãy cấp quyền hoặc chọn ảnh QR.'
      );
    }
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không đọc được ảnh.'));
      reader.readAsDataURL(file);
    });

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setStatusError(null);
    setStatusNotice(null);
    setIsScanningFile(true);

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setLastUploadedImage({
        base64: dataUrl,
        mimeType: file.type || 'image/jpeg',
      });

      const fileScanner = new Html5Qrcode('qr-hidden-decoder');
      try {
        const decoded = await fileScanner.scanFile(file, false);
        const parsed = parseXanhSMJson(decoded, 'qr-image', profile);
        setStatusNotice('Đã giải mã QR từ ảnh.');
        onApplyReceipt(parsed, true);
      } catch {
        setStatusError(
          'Không thấy mã QR rõ nét. Nhấn "AI đọc ảnh" bên dưới để nhận diện tự động.'
        );
      } finally {
        try {
          fileScanner.clear();
        } catch {
          // ignore
        }
      }
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Không xử lý được ảnh.'
      );
    } finally {
      setIsScanningFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleAiExtract = async () => {
    if (!lastUploadedImage) return;
    setIsAiScanning(true);
    setStatusError(null);
    setStatusNotice(null);

    try {
      const isCapacitorLocal =
        window.location.protocol === 'capacitor:' ||
        (window.location.hostname === 'localhost' && !window.location.port);
      const apiEndpoint = isCapacitorLocal
        ? 'https://ais-pre-jq4rscus4vrhex4cviqrec-201556448274.asia-southeast1.run.app/api/extract-receipt'
        : '/api/extract-receipt';
      const res = await fetch(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: lastUploadedImage.base64,
          mimeType: lastUploadedImage.mimeType,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || 'Không thể trích xuất dữ liệu ảnh.');
      }

      const r = payload.receipt;
      const nextReceipt: ReceiptData = {
        id: `rcp_${Date.now()}`,
        driver_name: r.driver_name || profile.driverName || '---',
        vehicle_license_plate:
          r.vehicle_license_plate || profile.vehicleLicensePlate || '---',
        order_id: r.order_id || '---',
        pickup: r.pickup || '---',
        dropoff: r.dropoff || '---',
        distance_display: r.distance_display || '0km',
        base_fee_display: r.base_fee_display || '0đ',
        addons_fee_display: r.addons_fee_display || '0đ',
        surcharge_fee_display: r.surcharge_fee_display || '0đ',
        discount_display: r.discount_display || '0đ',
        total_pay_display: r.total_pay_display || '0đ',
        printed_at: formatVietnamDateTime(),
        source: 'ai-scan',
        created_at_iso: new Date().toISOString(),
      };

      setStatusNotice('Đã đọc ảnh bằng AI.');
      onApplyReceipt(nextReceipt, true);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Lỗi kết nối AI.'
      );
    } finally {
      setIsAiScanning(false);
    }
  };

  const handleParseJson = () => {
    setStatusError(null);
    setStatusNotice(null);
    try {
      const parsed = parseXanhSMJson(jsonText, 'json', profile);
      setStatusNotice('Đã tạo biên lai từ JSON.');
      onApplyReceipt(parsed, true);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'JSON không hợp lệ.'
      );
    }
  };

  const handleLoadSample = () => {
    setStatusError(null);
    setJsonText(SAMPLE_XANH_SM_JSON);
    const parsed = parseXanhSMJson(SAMPLE_XANH_SM_JSON, 'sample', profile);
    setStatusNotice('Đã nạp mẫu thử.');
    onApplyReceipt(parsed, true);
  };

  return (
    <div className="space-y-4">
      {/* Hidden mount node required by Html5Qrcode file scanning */}
      <div id="qr-hidden-decoder" className="hidden" />

      {/* Segmented Mode Selector */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
        <button
          type="button"
          onClick={() => {
            setMode('qr');
          }}
          className={`min-h-[44px] min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg text-[11px] sm:text-sm font-medium transition-colors px-1.5 sm:px-2 ${
            mode === 'qr'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconCamera active={mode === 'qr'} className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span className="truncate">Quét QR</span>
        </button>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            setMode('json');
          }}
          className={`min-h-[44px] min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg text-[11px] sm:text-sm font-medium transition-colors px-1.5 sm:px-2 ${
            mode === 'json'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconFileCode active={mode === 'json'} className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span className="truncate">JSON</span>
        </button>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            setMode('manual');
          }}
          className={`min-h-[44px] min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg text-[11px] sm:text-sm font-medium transition-colors px-1.5 sm:px-2 ${
            mode === 'manual'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconEdit active={mode === 'manual'} className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span className="truncate">Nhập tay</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {statusError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs sm:text-sm text-red-800 leading-relaxed flex items-start gap-2">
          <IconError className="w-4 h-4 text-red-600 mt-0.5" />
          <span className="min-w-0 break-words">{statusError}</span>
        </div>
      )}
      {statusNotice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs sm:text-sm text-teal-900 leading-relaxed flex items-start gap-2">
          <IconSuccess className="w-4 h-4 text-emerald-600 mt-0.5" />
          <span className="min-w-0 break-words">{statusNotice}</span>
        </div>
      )}

      {/* Mode 1: QR Image + Live Camera + AI OCR */}
      {mode === 'qr' && (
        <div className="space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isScanningFile}
            className="w-full min-h-[76px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#008080] bg-teal-50/40 hover:bg-teal-50/80 active:scale-[0.99] transition-all px-4 py-4 text-[#007070]"
          >
            {isScanningFile ? (
              <IconLoading className="w-6 h-6 animate-spin" />
            ) : (
              <IconImagePlus className="w-6 h-6" />
            )}
            <span className="text-sm font-semibold text-center">
              {isScanningFile ? 'Đang quét ảnh...' : 'Chọn ảnh QR / chuyến đi'}
            </span>
            <span className="text-xs text-slate-500 text-center">
              Tự quét QR hoặc đọc chữ AI
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleToggleCamera}
              className={`min-h-[46px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors px-2 sm:px-3 ${
                isCameraActive
                  ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {isCameraActive ? (
                <>
                  <IconCameraOff className="w-4 h-4" />
                  <span className="truncate">Tắt camera</span>
                </>
              ) : (
                <>
                  <IconCamera className="w-4 h-4 text-[#008080]" />
                  <span className="truncate">Mở camera</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleLoadSample}
              className="min-h-[46px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 text-xs sm:text-sm font-medium transition-colors px-2 sm:px-3"
            >
              <IconFileText className="w-4 h-4 text-slate-500" />
              <span className="truncate">Mẫu thử</span>
            </button>
          </div>

          {lastUploadedImage && (
            <button
              type="button"
              onClick={handleAiExtract}
              disabled={isAiScanning}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium transition-colors px-4"
            >
              {isAiScanning ? (
                <IconLoading className="w-4 h-4 animate-spin" />
              ) : (
                <IconAiScan className="w-4 h-4 text-teal-300" />
              )}
              <span className="truncate">
                {isAiScanning ? 'Đang đọc ảnh...' : 'AI đọc ảnh'}
              </span>
            </button>
          )}

          {isCameraActive && (
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-black">
              <div id="qr-camera-viewfinder" className="w-full min-h-[260px]" />
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Paste JSON */}
      {mode === 'json' && (
        <div className="space-y-3">
          <div>
            <label
              htmlFor="json-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              JSON cuốc xe
            </label>
            <textarea
              id="json-input"
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              rows={6}
              placeholder='{"driver_name":"Nguyễn Văn A","vehicle_license_plate":"30K-123.45","order_id":"...","paths":[...],"total_pay_display":"120.000đ"}'
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleParseJson}
              className="min-h-[46px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold transition-colors px-3 truncate"
            >
              Tạo biên lai
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="min-h-[46px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors px-3 truncate"
            >
              Mẫu thử
            </button>
          </div>
        </div>
      )}

      {/* Mode 3: Full Manual Editor */}
      {mode === 'manual' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Tên tài xế
              </label>
              <input
                type="text"
                value={receipt.driver_name}
                onChange={(e) => onUpdateField('driver_name', e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Biển số xe
              </label>
              <input
                type="text"
                value={receipt.vehicle_license_plate}
                onChange={(e) =>
                  onUpdateField('vehicle_license_plate', e.target.value)
                }
                placeholder="30K-682.19"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Mã chuyến đi
              </label>
              <input
                type="text"
                value={receipt.order_id}
                onChange={(e) => onUpdateField('order_id', e.target.value)}
                placeholder="GSM-261215-8849201"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Ngày giờ in
              </label>
              <input
                type="text"
                value={receipt.printed_at}
                onChange={(e) => onUpdateField('printed_at', e.target.value)}
                placeholder="15/12/2026 22:55"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Điểm đón
            </label>
            <input
              type="text"
              value={receipt.pickup}
              onChange={(e) => onUpdateField('pickup', e.target.value)}
              placeholder="Sân bay Nội Bài, Sóc Sơn, Hà Nội"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Điểm trả
            </label>
            <input
              type="text"
              value={receipt.dropoff}
              onChange={(e) => onUpdateField('dropoff', e.target.value)}
              placeholder="72 Lê Thánh Tôn, Quận 1"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-1">
              <IconBrand className="w-3.5 h-3.5 text-[#5856D6]" />
              <span>Thông tin công ty (tùy chọn)</span>
            </label>
            <input
              type="text"
              value={receipt.companyName || ''}
              onChange={(e) =>
                onUpdateField(
                  'companyName',
                  e.target.value ? e.target.value : undefined
                )
              }
              maxLength={120}
              placeholder="VD: Công ty TNHH ABC (có thể để trống)"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5856D6]"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1 truncate">
                Quãng đường
              </label>
              <input
                type="text"
                value={receipt.distance_display}
                onChange={(e) => onUpdateField('distance_display', e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1 truncate">
                Cước phí
              </label>
              <input
                type="text"
                value={receipt.base_fee_display}
                onChange={(e) => onUpdateField('base_fee_display', e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1 truncate">
                Dịch vụ thêm
              </label>
              <input
                type="text"
                value={receipt.addons_fee_display}
                onChange={(e) => onUpdateField('addons_fee_display', e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1 truncate">
                Phụ phí
              </label>
              <input
                type="text"
                value={receipt.surcharge_fee_display}
                onChange={(e) =>
                  onUpdateField('surcharge_fee_display', e.target.value)
                }
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1 truncate">
                Giảm giá
              </label>
              <input
                type="text"
                value={receipt.discount_display}
                onChange={(e) => onUpdateField('discount_display', e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#007070] mb-1 truncate">
                Tổng tiền
              </label>
              <input
                type="text"
                value={receipt.total_pay_display}
                onChange={(e) => onUpdateField('total_pay_display', e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#008080] bg-teal-50/30 px-3 text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onApplyReceipt({ ...receipt, source: 'manual' }, true)}
            className="w-full min-h-[46px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold transition-colors px-4 truncate"
          >
            Xem trước &amp; In
          </button>
        </div>
      )}
    </div>
  );
};
