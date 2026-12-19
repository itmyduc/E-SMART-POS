import React, { useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  HardDrive,
  Info,
  Mail,
  MapPin,
  Phone,
  Smartphone,
  User,
} from 'lucide-react';
import { DriverProfile, PaperWidth, ReceiptData } from '../types/receipt';
import { BackupRecord, BackupSettings } from '../utils/backupManager';
import { PaymentQrProfile } from '../utils/vietqr';
import { ApkSetupPanel } from './ApkSetupPanel';
import { BackupRestorePanel } from './BackupRestorePanel';

export type AboutSection = 'overview' | 'backup' | 'apk';

interface DeveloperAboutPanelProps {
  activeSection: AboutSection;
  onChangeSection: (section: AboutSection) => void;
  profile: DriverProfile;
  paymentProfile: PaymentQrProfile;
  paperWidth: PaperWidth;
  history: ReceiptData[];
  backupSettings: BackupSettings;
  isBackingUp: boolean;
  backupVersionTick: number;
  onUpdateBackupSettings: (next: BackupSettings) => void;
  onRunManualBackup: () => Promise<BackupRecord | null>;
  onUpdateProfile: (next: DriverProfile) => void;
  onRestoreBackup: (payload: {
    history: ReceiptData[];
    profile?: DriverProfile;
    paymentProfile?: PaymentQrProfile;
    paperWidth?: PaperWidth;
  }) => void;
}

const DEVELOPER_INFO = {
  name: 'Phạm Văn Thông',
  role: 'Nhà phát triển ứng dụng & Giải pháp công nghệ',
  phoneRaw: '0984658462',
  phoneDisplay: '0984 658 462',
  email: 'itmyduc@gmail.com',
  address: 'Hương Sơn - Mỹ Đức - Hà Nội',
};

const APP_HIGHLIGHTS = [
  {
    value: 'K57 / K80',
    label: 'Khổ giấy in nhiệt',
  },
  {
    value: 'QR · AI · JSON',
    label: '3 nguồn tạo biên lai',
  },
  {
    value: 'RawBT · BLE',
    label: 'In trực tiếp Android',
  },
];

const SOLUTIONS = [
  {
    index: '01',
    title: 'Hệ thống In nhiệt & POS Di động',
    description:
      'In biên lai khổ K57 (58mm) và K80 (80mm) tối ưu cho tài xế, cửa hàng và dịch vụ vận tải qua RawBT ESC/POS, Bluetooth BLE và xuất ảnh PNG sắc nét.',
  },
  {
    index: '02',
    title: 'Nhận diện & Số hóa chứng từ AI',
    description:
      'Trích xuất dữ liệu chuyến đi từ ảnh chụp màn hình và quét mã QR tốc độ cao, loại bỏ thao tác nhập liệu thủ công.',
  },
  {
    index: '03',
    title: 'Thanh toán VietQR & Thống kê doanh thu',
    description:
      'Tự động sinh mã VietQR chuẩn Napas 247 theo số tiền từng chuyến đi, kèm biểu đồ doanh thu, thực nhận và khuyến mại theo ngày.',
  },
  {
    index: '04',
    title: 'Web, PWA & Android APK Offline-first',
    description:
      'Vận hành ổn định khi ngoại tuyến, hỗ trợ sao lưu/khôi phục JSON trực tiếp và đóng gói cài đặt trên mọi thiết bị Android.',
  },
];

export const DeveloperAboutPanel: React.FC<DeveloperAboutPanelProps> = ({
  activeSection,
  onChangeSection,
  profile,
  paymentProfile,
  paperWidth,
  history,
  backupSettings,
  isBackingUp,
  backupVersionTick,
  onUpdateBackupSettings,
  onRunManualBackup,
  onUpdateProfile,
  onRestoreBackup,
}) => {
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(
    null
  );

  const handleCopy = async (value: string, field: 'phone' | 'email') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="space-y-4">
      {/* Segmented Sub-Navigation: Tổng quan | Sao lưu | Cài APK */}
      <div
        role="tablist"
        aria-label="Mục trong Giới thiệu"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/75 border border-slate-200/80"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'overview'}
          onClick={() => onChangeSection('overview')}
          className={`min-h-[44px] px-2 sm:px-3 rounded-lg flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
            activeSection === 'overview'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Info className="w-4 h-4 shrink-0" />
          <span>Tổng quan</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'backup'}
          onClick={() => onChangeSection('backup')}
          className={`min-h-[44px] px-2 sm:px-3 rounded-lg flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
            activeSection === 'backup'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <HardDrive className="w-4 h-4 shrink-0" />
          <span>Sao lưu</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'apk'}
          onClick={() => onChangeSection('apk')}
          className={`min-h-[44px] px-2 sm:px-3 rounded-lg flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
            activeSection === 'apk'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Cài APK</span>
        </button>
      </div>

      {activeSection === 'backup' ? (
        <BackupRestorePanel
          history={history}
          profile={profile}
          paymentProfile={paymentProfile}
          paperWidth={paperWidth}
          backupSettings={backupSettings}
          isBackingUp={isBackingUp}
          backupVersionTick={backupVersionTick}
          onUpdateBackupSettings={onUpdateBackupSettings}
          onRunManualBackup={onRunManualBackup}
          onRestoreBackup={onRestoreBackup}
        />
      ) : activeSection === 'apk' ? (
        <ApkSetupPanel profile={profile} onUpdateProfile={onUpdateProfile} />
      ) : (
        <div className="space-y-4">
          {/* 1. App Identity Hero, Key Specs & Direct Shortcuts */}
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-5 sm:p-6 flex items-start gap-4">
              <img
                src="/pwa-192x192.png"
                alt="Biểu tượng E-SMART POS"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border border-slate-200/80 shrink-0 object-cover"
              />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 text-balance leading-snug">
                  E-SMART POS
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                  <span>Phiên bản 2.0.0</span>
                  <span aria-hidden="true">·</span>
                  <span>Hoạt động ngoại tuyến</span>
                  <span aria-hidden="true">·</span>
                  <span>Android APK &amp; PWA</span>
                </div>
                <p className="mt-2.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Ứng dụng chuyên dụng cho tài xế tạo và in biên lai nhiệt khổ K57/K80 từ mã QR, ảnh chụp chuyến đi AI hoặc dữ liệu JSON nhanh chóng, chính xác.
                </p>
              </div>
            </div>

            {/* Technical Highlights Row */}
            <div className="border-t border-slate-100 grid grid-cols-3 divide-x divide-slate-100 bg-slate-50/40">
              {APP_HIGHLIGHTS.map((item) => (
                <div
                  key={item.label}
                  className="px-3 py-3 sm:px-5 sm:py-3.5 text-center sm:text-left"
                >
                  <div className="text-xs sm:text-sm font-bold text-[#007070] tabular-nums truncate">
                    {item.value}
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>

            {/* Quick Access Shortcuts: Sao lưu & Khôi phục + Cài APK */}
            <div className="border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 bg-slate-50/70">
              <button
                type="button"
                onClick={() => onChangeSection('backup')}
                className="min-h-[64px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-100/80 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-[#007070] flex items-center justify-center shrink-0">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      Sao lưu &amp; Khôi phục
                    </div>
                    <div className="text-xs text-slate-500 truncate tabular-nums">
                      {history.length} biên lai ·{' '}
                      {backupSettings.enabled
                        ? `Tự động mỗi ${backupSettings.intervalDays} ngày`
                        : 'Sao lưu thủ công JSON'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onChangeSection('apk')}
                className="min-h-[64px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-100/80 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-[#007070] flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      Cài APK &amp; Cấu hình
                    </div>
                    <div className="text-xs text-slate-500 truncate tabular-nums">
                      Bản Android v2.0.0 · 4.4 MB · com.esmartpos.app
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </div>
          </section>

          {/* 2. Hồ sơ nhà phát triển & Liên hệ trực tiếp */}
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-teal-50 text-[#007070] flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#007070]">
                  Nhà phát triển ứng dụng
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-0.5 truncate">
                  {DEVELOPER_INFO.name}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {DEVELOPER_INFO.role}
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {/* Điện thoại / Zalo */}
              <div className="px-5 py-3 flex items-center justify-between gap-3">
                <a
                  href={`tel:${DEVELOPER_INFO.phoneRaw}`}
                  className="flex items-center gap-3 min-w-0 flex-1 min-h-[44px]"
                >
                  <Phone className="w-4 h-4 text-[#008080] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500">
                      Điện thoại / Zalo
                    </div>
                    <div className="text-sm font-semibold text-slate-900 tabular-nums">
                      {DEVELOPER_INFO.phoneDisplay}
                    </div>
                  </div>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy(DEVELOPER_INFO.phoneRaw, 'phone')}
                  aria-label="Sao chép số điện thoại"
                  className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  {copiedField === 'phone' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#007070]" />
                      <span className="text-[#007070]">Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>

              {/* Email */}
              <div className="px-5 py-3 flex items-center justify-between gap-3">
                <a
                  href={`mailto:${DEVELOPER_INFO.email}`}
                  className="flex items-center gap-3 min-w-0 flex-1 min-h-[44px]"
                >
                  <Mail className="w-4 h-4 text-[#008080] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500">Email liên hệ</div>
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {DEVELOPER_INFO.email}
                    </div>
                  </div>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy(DEVELOPER_INFO.email, 'email')}
                  aria-label="Sao chép địa chỉ email"
                  className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  {copiedField === 'email' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#007070]" />
                      <span className="text-[#007070]">Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>

              {/* Địa chỉ */}
              <div className="px-5 py-3.5 flex items-center gap-3 min-h-[56px]">
                <MapPin className="w-4 h-4 text-[#008080] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Địa chỉ</div>
                  <div className="text-sm font-medium text-slate-900">
                    {DEVELOPER_INFO.address}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-slate-50/70 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={`tel:${DEVELOPER_INFO.phoneRaw}`}
                className="min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold transition-colors px-4"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>Gọi ngay {DEVELOPER_INFO.phoneDisplay}</span>
              </a>
              <a
                href={`mailto:${DEVELOPER_INFO.email}`}
                className="min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors px-4"
              >
                <Mail className="w-4 h-4 text-[#008080] shrink-0" />
                <span>Gửi Email hợp tác</span>
              </a>
            </div>
          </section>

          {/* 3. Năng lực & Giải pháp triển khai (2-col Editorial Grid) */}
          <section className="space-y-2.5">
            <div className="px-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Năng lực &amp; Giải pháp triển khai
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SOLUTIONS.map((item) => (
                <div
                  key={item.index}
                  className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="font-mono text-xs font-semibold text-[#007070] tabular-nums">
                      {item.index}.
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 mt-1.5">
                      {item.title}
                    </h4>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Tư vấn & Phát triển theo yêu cầu */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Tư vấn &amp; Phát triển phần mềm theo yêu cầu
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
              Nhận thiết kế ứng dụng quản lý vận tải, hệ thống POS bán hàng, in hóa đơn nhiệt tự động, tích hợp thanh toán VietQR và tự động hóa quy trình bằng AI cho cá nhân, đội xe và doanh nghiệp.
            </p>
            <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span>{DEVELOPER_INFO.name}</span>
              <span aria-hidden="true">·</span>
              <span>{DEVELOPER_INFO.address}</span>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
