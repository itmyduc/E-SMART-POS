import React, { useEffect, useMemo, useState } from 'react';
import {
  IconBell,
  IconBrand,
  IconBug,
  IconCheck,
  IconChevronRight,
  IconClose,
  IconCode,
  IconCopy,
  IconDevice,
  IconFileText,
  IconGlobe,
  IconHistory,
  IconInfo,
  IconLoading,
  IconLocation,
  IconMail,
  IconMessage,
  IconPhone,
  IconRefresh,
  IconShield,
  IconStar,
  IconStorage,
  IconTile,
  IconTileTone,
  IconUpdate,
  IconUser,
  StatusDot,
  type AppIconComponent,
} from './AppIcons';
import {
  UpdateCheckResult,
  UpdateSettings,
  formatReleaseDateVi,
} from '../utils/appUpdateManager';
import { DriverProfile, PaperWidth, ReceiptData } from '../types/receipt';
import { BackupRecord, BackupSettings } from '../utils/backupManager';
import { PaymentQrProfile } from '../utils/vietqr';
import { APK_META, ApkSetupPanel } from './ApkSetupPanel';
import { BackupRestorePanel } from './BackupRestorePanel';
import { BrandMark } from './BrandLogo';
import {
  TOS_EFFECTIVE_DATE,
  TOS_RELEASE_EDITION,
  TOS_VERSION,
  TermsOfServiceView,
  TosAcceptanceRecord,
  loadTosAcceptance,
  saveTosAcceptance,
} from './TermsOfServiceView';

export type AboutSection = 'overview' | 'backup' | 'apk';

type InfoSheetId =
  | 'about'
  | 'changelog'
  | 'terms'
  | 'privacy'
  | 'licenses'
  | 'contact'
  | 'bug'
  | 'rate';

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
  updateSettings: UpdateSettings;
  isCheckingUpdate: boolean;
  updateCheckResult: UpdateCheckResult | null;
  updateCheckFeedback: {
    type: 'up_to_date' | 'error' | 'update';
    message: string;
  } | null;
  onUpdateUpdateSettings: (next: UpdateSettings) => void;
  onCheckUpdateManual: () => void;
  onOpenUpdateModal: () => void;
}

const DEVELOPER_INFO = {
  developer: 'E-SMART POS',
  brand: 'E-SMART POS',
  maintainer: 'Phạm Văn Thông',
  role: 'Nhà phát triển ứng dụng & Giải pháp công nghệ',
  platform: 'Android',
  phoneRaw: '0984658462',
  phoneDisplay: '0984 658 462',
  email: 'itmyduc@gmail.com',
  address: 'Hương Sơn - Mỹ Đức - Hà Nội',
};

const APP_DESCRIPTION =
  'Ứng dụng hỗ trợ quản lý chuyến đi, thống kê doanh thu, in biên lai và chia sẻ hóa đơn.';

const OPEN_SOURCE_PACKAGES: Array<{ name: string; license: string; purpose: string }> = [
  { name: 'React', license: 'MIT', purpose: 'Xây dựng giao diện người dùng' },
  { name: 'Vite', license: 'MIT', purpose: 'Công cụ biên dịch và đóng gói' },
  { name: 'Tailwind CSS', license: 'MIT', purpose: 'Hệ thống giao diện và kiểu chữ' },
  { name: 'Lucide Icons', license: 'ISC', purpose: 'Bộ biểu tượng tối giản' },
  { name: 'html5-qrcode', license: 'Apache-2.0', purpose: 'Quét mã QR bằng camera và ảnh' },
  { name: 'qrcode', license: 'MIT', purpose: 'Tạo mã VietQR và biên lai' },
  { name: 'vite-plugin-pwa', license: 'MIT', purpose: 'Hỗ trợ ngoại tuyến & PWA' },
  { name: 'Express', license: 'MIT', purpose: 'Máy chủ API và tải tệp' },
  { name: 'Firebase SDK', license: 'Apache-2.0', purpose: 'Tích hợp dịch vụ đám mây' },
];

const APP_SOLUTIONS = [
  {
    index: '01',
    title: 'In nhiệt K57 & K80 chuyên dụng',
    description:
      'Hỗ trợ RawBT ESC/POS, Bluetooth BLE và xuất ảnh PNG sắc nét tối ưu cho tài xế và điểm bán di động.',
  },
  {
    index: '02',
    title: 'Quét QR, OCR AI & JSON',
    description:
      'Nhận diện thông tin chuyến đi nhanh chóng từ camera, ảnh chụp màn hình hoặc dữ liệu có sẵn.',
  },
  {
    index: '03',
    title: 'VietQR & Thống kê trực quan',
    description:
      'Tự động sinh mã thanh toán theo từng chuyến đi kèm báo cáo doanh thu, thực nhận và khuyến mại.',
  },
  {
    index: '04',
    title: 'Sao lưu & vận hành ngoại tuyến',
    description:
      'Dữ liệu lưu an toàn trên thiết bị, hỗ trợ sao lưu/khôi phục JSON và cài đặt APK độc lập trên Android.',
  },
];

function parseDynamicVersionInfo(rawVersion: string): {
  versionName: string;
  buildNumber: string;
} {
  const versionMatch = rawVersion.match(/^\s*([0-9]+(?:\.[0-9]+)*)/);
  const buildMatch = rawVersion.match(/build\s*([0-9]+)/i);
  return {
    versionName: versionMatch?.[1] || rawVersion.trim() || '—',
    buildNumber: buildMatch?.[1] || '—',
  };
}

function getConfiguredWebsite(): string | null {
  const envUrl = import.meta.env.VITE_OFFICIAL_WEBSITE;
  if (typeof envUrl !== 'string') return null;
  const trimmed = envUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function useSystemDarkMode(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (event: MediaQueryListEvent) => setIsDark(event.matches);
    setIsDark(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return isDark;
}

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
  updateSettings,
  isCheckingUpdate,
  updateCheckResult,
  updateCheckFeedback,
  onUpdateUpdateSettings,
  onCheckUpdateManual,
  onOpenUpdateModal,
}) => {
  const isSystemDark = useSystemDarkMode();
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(null);
  const [activeSheet, setActiveSheet] = useState<InfoSheetId | null>(null);
  const [ratingStars, setRatingStars] = useState<number>(5);
  const [ratingNote, setRatingNote] = useState('');
  const [bugSummary, setBugSummary] = useState('');
  const [tosAcceptance, setTosAcceptance] = useState<TosAcceptanceRecord | null>(
    () => loadTosAcceptance()
  );
  const [tosJustConfirmed, setTosJustConfirmed] = useState(false);

  const handleConfirmTos = () => {
    const saved = saveTosAcceptance();
    setTosAcceptance(saved);
    setTosJustConfirmed(true);
    window.setTimeout(() => {
      setActiveSheet(null);
      setTosJustConfirmed(false);
    }, 450);
  };

  const { versionName, buildNumber } = useMemo(
    () => parseDynamicVersionInfo(APK_META.version),
    []
  );

  const officialWebsite = useMemo(() => getConfiguredWebsite(), []);

  useEffect(() => {
    if (!activeSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSheet(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSheet]);

  const handleCopy = async (value: string, field: 'phone' | 'email') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const buildMailtoHref = (subject: string, body: string) =>
    `mailto:${DEVELOPER_INFO.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const bugReportHref = buildMailtoHref(
    `[E-SMART POS v${versionName}] Báo cáo lỗi`,
    `Phiên bản: ${versionName} (Build ${buildNumber})\nGói ứng dụng: ${APK_META.targetPackageId}\nNền tảng: ${DEVELOPER_INFO.platform}\n\nMô tả lỗi:\n${bugSummary.trim() || '(Nhập mô tả chi tiết tình huống gặp lỗi tại đây)'}\n`
  );

  const ratingFeedbackHref = buildMailtoHref(
    `[E-SMART POS v${versionName}] Đánh giá ${ratingStars}/5 sao`,
    `Mức đánh giá: ${ratingStars}/5 sao\nPhiên bản: ${versionName} (Build ${buildNumber})\n\nGóp ý của bạn:\n${ratingNote.trim() || '(Chia sẻ trải nghiệm sử dụng ứng dụng)'}\n`
  );

  const settingsMenuItems: Array<{
    id: InfoSheetId;
    title: string;
    subtitle: string;
    icon: AppIconComponent;
    tone: IconTileTone;
  }> = [
    {
      id: 'about',
      title: 'Giới thiệu ứng dụng',
      subtitle: 'Tổng quan tính năng và nền tảng hỗ trợ',
      icon: IconInfo,
      tone: 'blue',
    },
    {
      id: 'changelog',
      title: 'Lịch sử cập nhật',
      subtitle: `Phiên bản hiện tại ${versionName} (Build ${buildNumber})`,
      icon: IconHistory,
      tone: 'brand',
    },
    {
      id: 'terms',
      title: 'Điều khoản dịch vụ',
      subtitle:
        tosAcceptance?.accepted && tosAcceptance.version === TOS_VERSION
          ? `Đã đồng ý · Phiên bản ${TOS_VERSION} · ${TOS_RELEASE_EDITION}`
          : `Phiên bản ${TOS_VERSION} · Hiệu lực ${TOS_EFFECTIVE_DATE} · Miễn phí`,
      icon: IconFileText,
      tone: 'blue',
    },
    {
      id: 'privacy',
      title: 'Chính sách quyền riêng tư',
      subtitle: 'Quyền camera, bộ nhớ và lưu trữ cục bộ',
      icon: IconShield,
      tone: 'emerald',
    },
    {
      id: 'licenses',
      title: 'Giấy phép mã nguồn mở',
      subtitle: `${OPEN_SOURCE_PACKAGES.length} thư viện đang sử dụng`,
      icon: IconCode,
      tone: 'neutral',
    },
    {
      id: 'contact',
      title: 'Liên hệ nhà phát triển',
      subtitle: DEVELOPER_INFO.email,
      icon: IconMessage,
      tone: 'brand',
    },
    {
      id: 'bug',
      title: 'Báo cáo lỗi',
      subtitle: 'Gửi mô tả lỗi qua ứng dụng email',
      icon: IconBug,
      tone: 'red',
    },
    {
      id: 'rate',
      title: 'Đánh giá ứng dụng',
      subtitle: 'Gửi phản hồi trải nghiệm sử dụng',
      icon: IconStar,
      tone: 'amber',
    },
  ];

  const renderSheetContent = (sheet: InfoSheetId) => {
    switch (sheet) {
      case 'about':
        return (
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <BrandMark
                size={56}
                label="Logo E-SMART POS"
                className="w-14 h-14 rounded-[14px] shrink-0 shadow-[0_4px_14px_rgba(10,77,158,0.18)]"
              />
              <div className="min-w-0">
                <div className="text-base font-bold text-[#1C1C1E] dark:text-white">
                  E-SMART POS
                </div>
                <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums mt-0.5">
                  Phiên bản {versionName} · Build {buildNumber} · {APK_META.targetPackageId}
                </div>
              </div>
            </div>
            <p className="text-sm text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
              {APP_DESCRIPTION}
            </p>
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] border-t border-b border-black/[0.06] dark:border-white/[0.08]">
              {APP_SOLUTIONS.map((item) => (
                <div key={item.index} className="py-3">
                  <div className="text-xs font-semibold text-[#007070] dark:text-[#5EEAD4] tabular-nums">
                    {item.index}. {item.title}
                  </div>
                  <p className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] mt-1 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        );

      case 'changelog': {
        const remoteHistory = updateCheckResult?.latest?.history || [];
        return (
          <div className="space-y-4">
            {updateCheckResult?.hasUpdate && updateCheckResult.latest && (
              <div className="rounded-[18px] bg-[#008080]/10 dark:bg-[#14B8A6]/15 border border-[#008080]/20 dark:border-[#5EEAD4]/25 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#007070] dark:text-[#5EEAD4] tabular-nums">
                    Bản mới {updateCheckResult.latest.versionName} (Build {updateCheckResult.latest.versionCode})
                  </div>
                  <div className="text-[12px] text-[#3A3A3C] dark:text-[#D1D1D6]">
                    Phát hành {formatReleaseDateVi(updateCheckResult.latest.releaseDate)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet(null);
                    onOpenUpdateModal();
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold shrink-0 transition-colors"
                >
                  Xem cập nhật
                </button>
              </div>
            )}

            {remoteHistory.length > 0 ? (
              remoteHistory.map((entry, idx) => {
                const isCurrent =
                  entry.versionName === versionName &&
                  String(entry.versionCode) === buildNumber;
                const typeLabel =
                  entry.updateType === 'mandatory'
                    ? 'Bắt buộc'
                    : entry.updateType === 'important'
                    ? 'Quan trọng'
                    : 'Thông thường';
                return (
                  <div
                    key={`${entry.versionName}-${entry.versionCode}`}
                    className={
                      idx < remoteHistory.length - 1
                        ? 'pb-4 border-b border-black/[0.06] dark:border-white/[0.08]'
                        : ''
                    }
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                        Phiên bản {entry.versionName} (Build {entry.versionCode})
                      </h4>
                      <span className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums shrink-0">
                        {isCurrent ? 'Hiện tại · ' : ''}
                        {formatReleaseDateVi(entry.releaseDate)} · {typeLabel}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed list-disc pl-4">
                      {(entry.releaseNotes || entry.whatsNew || []).map((note, nIdx) => (
                        <li key={nIdx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                );
              })
            ) : (
              <>
                <div className="pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                      Phiên bản {versionName} (Build {buildNumber})
                    </h4>
                    <span className="text-xs text-[#007070] dark:text-[#5EEAD4]">
                      Hiện tại · 19/12/2026
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed list-disc pl-4">
                    <li>Chuyển toàn bộ cơ chế kiểm tra phiên bản mới sang giao thức System Release chính thức, tách biệt hoàn toàn địa chỉ kiểm tra với liên kết tải APK.</li>
                    <li>Nâng cấp giao diện thông báo cập nhật Apple Design: tiêu đề &quot;PHIÊN BẢN MỚI ĐÃ SẴN SÀNG&quot;, bổ sung nút KIỂM TRA LẠI và TẢI CẬP NHẬT trực quan.</li>
                    <li>Hiển thị trực quan trạng thái kết nối máy chủ và tiến trình tải xuống; đóng gói APK bản 2.4.2 (Build 10) ký cố định không xung đột.</li>
                  </ul>
                </div>
                <div className="pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    Phiên bản 2.4.1 (Build 9)
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed list-disc pl-4">
                    <li>Sửa triệt để lỗi JSON Parsing (&quot;Unexpected token &apos;&lt;&apos;&quot;) trên cả Web và Android APK thông qua bộ đọc fetch an toàn kiểm tra HTTP status, Content-Type và phát hiện HTML trước khi giải mã JSON.</li>
                    <li>Chuẩn hóa toàn bộ API máy chủ (/api/*) trả về cấu trúc JSON thống nhất kèm bộ xử lý 404/400/500 dạng JSON, ngăn trả về trang HTML mặc định.</li>
                    <li>Đóng gói lại APK bản 2.4.1 (Build 9) ký cố định không xung đột với các phiên bản cũ.</li>
                  </ul>
                </div>
                <div className="pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    Phiên bản 2.4.0 (Build 8)
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed list-disc pl-4">
                    <li>Tích hợp tính năng tự động kiểm tra và thông báo cập nhật phiên bản mới theo phong cách Apple Design (Light &amp; Dark Mode).</li>
                    <li>Hỗ trợ phân loại cập nhật (Thông thường, Quan trọng, Bắt buộc), hiển thị tiến trình tải %, xác minh SHA-256 và chữ ký số APK trước khi cài.</li>
                    <li>Bổ sung mục Cài đặt cập nhật (bật/tắt tự động kiểm tra, thông báo, kiểm tra thủ công, lịch sử cập nhật) và chuẩn hóa khóa ký APK cố định.</li>
                  </ul>
                </div>
                <div className="pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    Phiên bản 2.3.0 (Build 7)
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed list-disc pl-4">
                    <li>Ra mắt trang Điều khoản dịch vụ (FREE – NON-PROFIT) theo phong cách Apple Design / iOS Settings hỗ trợ Light &amp; Dark Mode.</li>
                    <li>Bổ sung thông tin phiên bản điều khoản, ngày hiệu lực và nút Xác nhận và Đồng ý tối ưu thao tác trên Android.</li>
                    <li>Đóng gói, căn chỉnh zipalign và ký số V1/V2/V3 bản cập nhật mới.</li>
                  </ul>
                </div>
                <div className="pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    Phiên bản 2.2.0 (Build 6)
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed list-disc pl-4">
                    <li>Thiết kế lại hệ thống biểu tượng tối giản phong cách Apple iOS 28 / Liquid Glass hỗ trợ Light &amp; Dark Mode.</li>
                    <li>Chuẩn hóa logo thương hiệu E-SMART POS trên ứng dụng, màn hình khởi động và biểu tượng cài đặt Android.</li>
                    <li>Đồng bộ thư mục lưu trữ mới <span className="font-mono">E-SMART_POS</span> nhưng vẫn đọc và bảo toàn dữ liệu cũ trong <span className="font-mono">XanhSM_POS</span>.</li>
                    <li>Giữ nguyên màu gốc logo V XANH SM khi xem trước, tối ưu đơn sắc 1-bit khi in nhiệt K57/K80 và đồng bộ nhận diện khi chia sẻ hóa đơn.</li>
                  </ul>
                </div>
                <div className="pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    Phiên bản 2.1.0 (Build 5)
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed list-disc pl-4">
                    <li>Tối ưu ngôn ngữ tiếng Việt ngắn gọn, dễ đọc theo phong cách Apple iOS.</li>
                    <li>Đồng bộ icon Lucide, chấm trạng thái kết nối trực tiếp kèm chú thích khi chạm.</li>
                    <li>Cải thiện hiển thị responsive, tránh tràn chữ trên điện thoại màn hình nhỏ.</li>
                    <li>Đóng gói, căn chỉnh zipalign và ký số V1/V2/V3 hợp lệ.</li>
                  </ul>
                </div>
                <div className="pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    Phiên bản 2.0.0 (Build 4)
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed list-disc pl-4">
                    <li>Chuẩn hóa nhận diện thương hiệu E-SMART POS và mã gói <span className="font-mono">{APK_META.targetPackageId}</span>.</li>
                    <li>Thiết kế lại trang Thông tin nhà phát triển theo phong cách Apple iOS hỗ trợ Dark Mode tự động.</li>
                  </ul>
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                    Phiên bản 1.2 (Build 3)
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed list-disc pl-4">
                    <li>Tối ưu dashboard phân tích doanh thu và sao lưu/khôi phục JSON.</li>
                    <li>Hỗ trợ in nhiệt K57/K80 qua RawBT, Bluetooth và xuất ảnh PNG.</li>
                  </ul>
                </div>
              </>
            )}
          </div>
        );
      }

      case 'terms':
        return (
          <TermsOfServiceView
            developerName={DEVELOPER_INFO.developer}
            acceptance={tosAcceptance}
            justConfirmed={tosJustConfirmed}
            onConfirmAccept={handleConfirmTos}
          />
        );

      case 'privacy':
        return (
          <div className="space-y-3 text-sm text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
            <p>
              Lịch sử biên lai, cấu hình tài xế và thông tin QR thanh toán được lưu trực tiếp trên thiết bị của bạn (lưu trữ cục bộ).
            </p>
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] border-t border-b border-black/[0.06] dark:border-white/[0.08] text-xs">
              <div className="py-2.5">
                <div className="font-semibold text-[#1C1C1E] dark:text-white">Quyền Camera</div>
                <p className="text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5">
                  Chỉ sử dụng khi bạn chủ động quét mã QR chuyến đi trực tiếp.
                </p>
              </div>
              <div className="py-2.5">
                <div className="font-semibold text-[#1C1C1E] dark:text-white">Quyền Bộ nhớ</div>
                <p className="text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5">
                  Chỉ dùng để lưu ảnh hóa đơn và đọc/ghi tệp sao lưu JSON theo yêu cầu của bạn.
                </p>
              </div>
              <div className="py-2.5">
                <div className="font-semibold text-[#1C1C1E] dark:text-white">Quyền Bluetooth</div>
                <p className="text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5">
                  Phục vụ kết nối và in biên lai trực tiếp đến máy in nhiệt K57/K80.
                </p>
              </div>
            </div>
          </div>
        );

      case 'licenses':
        return (
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {OPEN_SOURCE_PACKAGES.map((pkg) => (
              <div
                key={pkg.name}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#1C1C1E] dark:text-white truncate">
                    {pkg.name}
                  </div>
                  <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] truncate">
                    {pkg.purpose}
                  </div>
                </div>
                <span className="font-mono text-xs text-[#6E6E73] dark:text-[#AEAEB2] shrink-0">
                  {pkg.license}
                </span>
              </div>
            ))}
          </div>
        );

      case 'contact':
        return (
          <div className="space-y-4">
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] border-t border-b border-black/[0.06] dark:border-white/[0.08]">
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2]">Người phụ trách</div>
                  <div className="text-sm font-semibold text-[#1C1C1E] dark:text-white">
                    {DEVELOPER_INFO.maintainer}
                  </div>
                  <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5">
                    {DEVELOPER_INFO.address}
                  </div>
                </div>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2]">Email hỗ trợ</div>
                  <div className="text-sm font-medium text-[#1C1C1E] dark:text-white truncate">
                    {DEVELOPER_INFO.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(DEVELOPER_INFO.email, 'email')}
                  className="min-h-[40px] px-3 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-xs font-medium text-[#1C1C1E] dark:text-white flex items-center gap-1.5 shrink-0 transition-colors hover:bg-black/[0.08] dark:hover:bg-white/[0.14]"
                >
                  {copiedField === 'email' ? (
                    <>
                      <IconCheck className="w-3.5 h-3.5 text-[#007070] dark:text-[#5EEAD4]" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <IconCopy className="w-3.5 h-3.5" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2]">Điện thoại / Zalo</div>
                  <div className="text-sm font-medium text-[#1C1C1E] dark:text-white tabular-nums">
                    {DEVELOPER_INFO.phoneDisplay}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(DEVELOPER_INFO.phoneRaw, 'phone')}
                  className="min-h-[40px] px-3 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-xs font-medium text-[#1C1C1E] dark:text-white flex items-center gap-1.5 shrink-0 transition-colors hover:bg-black/[0.08] dark:hover:bg-white/[0.14]"
                >
                  {copiedField === 'phone' ? (
                    <>
                      <IconCheck className="w-3.5 h-3.5 text-[#007070] dark:text-[#5EEAD4]" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <IconCopy className="w-3.5 h-3.5" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={`tel:${DEVELOPER_INFO.phoneRaw}`}
                className="min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
              >
                <IconPhone className="w-4 h-4" />
                <span>Gọi {DEVELOPER_INFO.phoneDisplay}</span>
              </a>
              <a
                href={`mailto:${DEVELOPER_INFO.email}`}
                className="min-h-[44px] px-4 rounded-xl bg-black/[0.05] dark:bg-white/[0.1] hover:bg-black/[0.08] dark:hover:bg-white/[0.15] text-[#1C1C1E] dark:text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
              >
                <IconMail className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4]" />
                <span>Mở Email</span>
              </a>
            </div>
          </div>
        );

      case 'bug':
        return (
          <div className="space-y-4">
            <p className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed">
              Thông tin phiên bản <strong className="tabular-nums">{versionName} (Build {buildNumber})</strong> và nền tảng Android sẽ tự động đính kèm vào email báo lỗi.
            </p>
            <div>
              <label
                htmlFor="bug-summary-input"
                className="block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6] mb-1.5"
              >
                Mô tả vấn đề gặp phải
              </label>
              <textarea
                id="bug-summary-input"
                rows={4}
                value={bugSummary}
                onChange={(e) => setBugSummary(e.target.value)}
                placeholder="Ví dụ: màn hình đang thao tác, thông báo lỗi hiển thị..."
                className="w-full rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.06] dark:border-white/10 px-3.5 py-2.5 text-sm text-[#1C1C1E] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <a
              href={bugReportHref}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
            >
              <IconMail className="w-4 h-4" />
              <span>Gửi báo cáo qua Email</span>
            </a>
          </div>
        );

      case 'rate':
        return (
          <div className="space-y-4">
            <div className="text-center py-1">
              <div className="text-sm font-medium text-[#1C1C1E] dark:text-white mb-2.5">
                Mức độ hài lòng với E-SMART POS
              </div>
              <div className="inline-flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`${star} sao`}
                    onClick={() => setRatingStars(star)}
                    className="w-11 h-11 rounded-xl flex items-center justify-center transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
                  >
                    <IconStar
                      active={star <= ratingStars}
                      className={`w-7 h-7 transition-colors ${
                        star <= ratingStars
                          ? 'fill-[#FF9500] text-[#FF9500]'
                          : 'text-[#C7C7CC] dark:text-[#48484A]'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label
                htmlFor="rating-note-input"
                className="block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6] mb-1.5"
              >
                Góp ý thêm (tùy chọn)
              </label>
              <textarea
                id="rating-note-input"
                rows={3}
                value={ratingNote}
                onChange={(e) => setRatingNote(e.target.value)}
                placeholder="Chia sẻ điều bạn thích hoặc muốn cải thiện..."
                className="w-full rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.06] dark:border-white/10 px-3.5 py-2.5 text-sm text-[#1C1C1E] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <a
              href={ratingFeedbackHref}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
            >
              <IconMail className="w-4 h-4" />
              <span>Gửi đánh giá qua Email</span>
            </a>
          </div>
        );
    }
  };

  const activeSheetMeta = activeSheet
    ? settingsMenuItems.find((item) => item.id === activeSheet)
    : null;

  return (
    <div className="space-y-4">
      {/* Segmented Sub-Navigation: Tổng quan | Sao lưu | Cài APK */}
      <div
        role="tablist"
        aria-label="Mục thông tin"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/75 border border-slate-200/80"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'overview'}
          onClick={() => onChangeSection('overview')}
          className={`min-h-[44px] min-w-0 px-1.5 sm:px-3 rounded-lg flex items-center justify-center gap-1 sm:gap-1.5 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
            activeSection === 'overview'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconInfo active={activeSection === 'overview'} className="w-4 h-4" />
          <span className="truncate">Tổng quan</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'backup'}
          onClick={() => onChangeSection('backup')}
          className={`min-h-[44px] min-w-0 px-1.5 sm:px-3 rounded-lg flex items-center justify-center gap-1 sm:gap-1.5 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
            activeSection === 'backup'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconStorage active={activeSection === 'backup'} className="w-4 h-4" />
          <span className="truncate">Sao lưu</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'apk'}
          onClick={() => onChangeSection('apk')}
          className={`min-h-[44px] min-w-0 px-1.5 sm:px-3 rounded-lg flex items-center justify-center gap-1 sm:gap-1.5 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
            activeSection === 'apk'
              ? 'bg-white text-[#007070] shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconDevice active={activeSection === 'apk'} className="w-4 h-4" />
          <span className="truncate">Cài APK</span>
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
        /* Scoped Auto Light / Dark Mode container for Developer Information only */
        <div
          className={`${
            isSystemDark ? 'dark' : ''
          } rounded-[28px] transition-colors duration-200`}
          style={{
            fontFamily:
              '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Be Vietnam Pro", system-ui, sans-serif',
          }}
        >
          <div className="rounded-[28px] bg-[#F2F2F7] dark:bg-[#000000] p-4 sm:p-6 space-y-6 transition-colors duration-200">
            {/* 1. Apple Developer App Identity Header */}
            <section
              aria-label="Thông tin ứng dụng"
              className="rounded-[24px] bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl p-6 text-center shadow-[0_2px_16px_rgba(0,0,0,0.04)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]"
            >
              <BrandMark
                size={80}
                label="Logo E-SMART POS"
                className="w-20 h-20 mx-auto rounded-[20px] shadow-[0_10px_28px_rgba(10,77,158,0.22)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.48)]"
              />
              <h2 className="mt-4 text-[22px] sm:text-2xl font-bold tracking-tight text-[#1C1C1E] dark:text-white text-balance">
                E-SMART POS
              </h2>
              <p className="mt-1.5 max-w-md mx-auto text-[13px] sm:text-sm text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed">
                {APP_DESCRIPTION}
              </p>

              {/* Unboxed Dynamic Version Metadata */}
              <div className="mt-5 pt-4 border-t border-black/[0.06] dark:border-white/[0.08] grid grid-cols-3 divide-x divide-black/[0.06] dark:divide-white/[0.08]">
                <div className="px-1.5 min-w-0">
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93] truncate">
                    Phiên bản
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums truncate">
                    {versionName}
                  </div>
                </div>
                <div className="px-1.5 min-w-0">
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93] truncate">
                    Build
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums truncate">
                    {buildNumber}
                  </div>
                </div>
                <div className="px-1.5 min-w-0" title="Đang hoạt động">
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93] truncate">
                    Trạng thái
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[#1E8E3E] dark:text-[#30D158] inline-flex items-center justify-center gap-1.5 max-w-full">
                    <StatusDot state="online" />
                    <span className="truncate">Hoạt động</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Shortcuts to Existing App Sections */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangeSection('backup')}
                className="min-h-[60px] rounded-[20px] bg-white/90 dark:bg-[#1C1C1E] px-4 py-3 flex items-center justify-between gap-3 text-left border border-black/[0.04] dark:border-white/[0.08] hover:bg-white dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="brand" size="lg">
                    <IconStorage className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                      Sao lưu &amp; Khôi phục
                    </div>
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] truncate tabular-nums">
                      {history.length} biên lai ·{' '}
                      {backupSettings.enabled
                        ? `Mỗi ${backupSettings.intervalDays} ngày`
                        : 'Thủ công JSON'}
                    </div>
                  </div>
                </div>
                <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
              </button>

              <button
                type="button"
                onClick={() => onChangeSection('apk')}
                className="min-h-[60px] rounded-[20px] bg-white/90 dark:bg-[#1C1C1E] px-4 py-3 flex items-center justify-between gap-3 text-left border border-black/[0.04] dark:border-white/[0.08] hover:bg-white dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="blue" size="lg">
                    <IconDevice className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                      Cài APK &amp; Cấu hình
                    </div>
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] truncate tabular-nums">
                      v{versionName} · {APK_META.sizeLabel} · {APK_META.targetPackageId}
                    </div>
                  </div>
                </div>
                <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
              </button>
            </section>

            {/* 1.5 Apple Settings-Style Software Update Settings */}
            <section className="space-y-2.5" aria-label="Cập nhật ứng dụng">
              <div className="px-2 flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold text-[#6E6E73] dark:text-[#8E8E93]">
                  Cập nhật phiên bản
                </h3>
                {updateSettings.lastCheckedAt && (
                  <span className="text-[11px] text-[#8E8E93] dark:text-[#8E8E93] tabular-nums truncate">
                    Kiểm tra:{' '}
                    {new Date(updateSettings.lastCheckedAt).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {formatReleaseDateVi(updateSettings.lastCheckedAt)}
                  </span>
                )}
              </div>

              <div className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.04] dark:border-white/[0.08] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {/* Manual Update Check Row */}
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <IconTile
                      tone={updateCheckResult?.hasUpdate ? 'amber' : 'blue'}
                      size="md"
                    >
                      {isCheckingUpdate ? (
                        <IconLoading className="w-[17px] h-[17px] animate-spin" />
                      ) : (
                        <IconUpdate className="w-[17px] h-[17px]" />
                      )}
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-[#1C1C1E] dark:text-white leading-snug truncate">
                        {updateCheckResult?.hasUpdate && updateCheckResult.latest
                          ? `Có bản mới ${updateCheckResult.latest.versionName}`
                          : 'Kiểm tra cập nhật'}
                      </div>
                      <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] leading-snug tabular-nums truncate">
                        Hiện tại: {versionName} (Build {buildNumber})
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {updateCheckResult?.hasUpdate && updateCheckResult.latest && (
                      <button
                        type="button"
                        onClick={onOpenUpdateModal}
                        className="min-h-[38px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold whitespace-nowrap transition-colors"
                      >
                        Cập nhật
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onCheckUpdateManual}
                      disabled={isCheckingUpdate}
                      className="min-h-[38px] px-3 rounded-xl bg-black/[0.05] dark:bg-white/[0.1] hover:bg-black/[0.08] dark:hover:bg-white/[0.16] disabled:opacity-60 text-[#1C1C1E] dark:text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <IconRefresh
                        className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`}
                      />
                      <span>{isCheckingUpdate ? 'Đang kiểm...' : 'Kiểm tra'}</span>
                    </button>
                  </div>
                </div>

                {/* Inline check feedback (when available) */}
                {updateCheckFeedback && (
                  <div
                    className={`px-4 py-2.5 text-[12px] leading-relaxed ${
                      updateCheckFeedback.type === 'error'
                        ? 'bg-[#FF3B30]/8 dark:bg-[#FF453A]/12 text-[#D70015] dark:text-[#FF857D]'
                        : updateCheckFeedback.type === 'update'
                        ? 'bg-[#008080]/8 dark:bg-[#14B8A6]/12 text-[#007070] dark:text-[#5EEAD4]'
                        : 'bg-[#34C759]/8 dark:bg-[#30D158]/10 text-[#1E8E3E] dark:text-[#6EE792]'
                    }`}
                  >
                    {updateCheckFeedback.message}
                  </div>
                )}

                {/* Toggle: Auto check for updates */}
                <div className="px-4 py-3 flex items-center justify-between gap-3 min-h-[58px]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <IconTile tone="emerald" size="md">
                      <IconRefresh className="w-[17px] h-[17px]" />
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-[#1C1C1E] dark:text-white leading-snug">
                        Tự động kiểm tra phiên bản
                      </div>
                      <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] leading-snug">
                        Kiểm tra định kỳ khi mở app · Tiết kiệm pin &amp; mạng
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={updateSettings.autoCheckEnabled}
                    aria-label="Bật hoặc tắt tự động kiểm tra phiên bản"
                    onClick={() =>
                      onUpdateUpdateSettings({
                        ...updateSettings,
                        autoCheckEnabled: !updateSettings.autoCheckEnabled,
                      })
                    }
                    className={`relative inline-flex h-[30px] w-[50px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] ${
                      updateSettings.autoCheckEnabled
                        ? 'bg-[#34C759] dark:bg-[#30D158]'
                        : 'bg-[#E5E5EA] dark:bg-[#3A3A3C]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-[26px] w-[26px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        updateSettings.autoCheckEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Toggle: Update notifications */}
                <div className="px-4 py-3 flex items-center justify-between gap-3 min-h-[58px]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <IconTile tone="indigo" size="md">
                      <IconBell className="w-[17px] h-[17px]" />
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-[#1C1C1E] dark:text-white leading-snug">
                        Thông báo cập nhật
                      </div>
                      <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] leading-snug">
                        Hiển thị hộp thoại khi có bản phát hành mới
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={updateSettings.notificationsEnabled}
                    aria-label="Bật hoặc tắt thông báo cập nhật"
                    onClick={() =>
                      onUpdateUpdateSettings({
                        ...updateSettings,
                        notificationsEnabled: !updateSettings.notificationsEnabled,
                      })
                    }
                    className={`relative inline-flex h-[30px] w-[50px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] ${
                      updateSettings.notificationsEnabled
                        ? 'bg-[#34C759] dark:bg-[#30D158]'
                        : 'bg-[#E5E5EA] dark:bg-[#3A3A3C]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-[26px] w-[26px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        updateSettings.notificationsEnabled
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Shortcut to Changelog / Update History */}
                <button
                  type="button"
                  onClick={() => setActiveSheet('changelog')}
                  className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.04] active:bg-black/[0.05] dark:active:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#008080]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <IconTile tone="brand" size="md">
                      <IconHistory className="w-[17px] h-[17px]" />
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-[#1C1C1E] dark:text-white leading-snug truncate">
                        Lịch sử cập nhật
                      </div>
                      <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] leading-snug truncate">
                        Xem chi tiết thay đổi của từng phiên bản phát hành
                      </div>
                    </div>
                  </div>
                  <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
                </button>
              </div>
            </section>

            {/* 2. Thông tin nhà phát triển (Individual iOS Info Cards) */}
            <section className="space-y-2.5">
              <h3 className="px-2 text-[13px] font-semibold text-[#6E6E73] dark:text-[#8E8E93]">
                Thông tin nhà phát triển
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center gap-3 border border-black/[0.04] dark:border-white/[0.08]">
                  <IconTile tone="brand" size="lg">
                    <IconUser className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">
                      Nhà phát triển
                    </div>
                    <div className="text-[15px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                      {DEVELOPER_INFO.developer}
                    </div>
                    <div className="text-[11px] text-[#8E8E93] dark:text-[#8E8E93] truncate">
                      {DEVELOPER_INFO.maintainer}
                    </div>
                  </div>
                </div>

                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center gap-3 border border-black/[0.04] dark:border-white/[0.08]">
                  <IconTile tone="indigo" size="lg">
                    <IconBrand className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">
                      Thương hiệu
                    </div>
                    <div className="text-[15px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                      {DEVELOPER_INFO.brand}
                    </div>
                  </div>
                </div>

                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center gap-3 border border-black/[0.04] dark:border-white/[0.08]">
                  <IconTile tone="emerald" size="lg">
                    <IconDevice className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">
                      Nền tảng
                    </div>
                    <div className="text-[15px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                      {DEVELOPER_INFO.platform}
                    </div>
                  </div>
                </div>

                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center gap-3 border border-black/[0.04] dark:border-white/[0.08]">
                  <IconTile tone="neutral" size="lg">
                    <IconLocation className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">
                      Địa chỉ
                    </div>
                    <div className="text-[14px] font-medium text-[#1C1C1E] dark:text-white truncate">
                      {DEVELOPER_INFO.address}
                    </div>
                  </div>
                </div>

                {/* Email hỗ trợ (opens mail app) */}
                <a
                  href={`mailto:${DEVELOPER_INFO.email}`}
                  className="min-h-[64px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center justify-between gap-3 border border-black/[0.04] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconTile tone="blue" size="lg">
                      <IconMail className="w-[18px] h-[18px]" />
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">
                        Email hỗ trợ
                      </div>
                      <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                        {DEVELOPER_INFO.email}
                      </div>
                    </div>
                  </div>
                  <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
                </a>

                {/* Kênh hỗ trợ (configured phone / Zalo) */}
                <a
                  href={`tel:${DEVELOPER_INFO.phoneRaw}`}
                  className="min-h-[64px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center justify-between gap-3 border border-black/[0.04] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconTile tone="brand" size="lg">
                      <IconPhone className="w-[18px] h-[18px]" />
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">
                        Kênh hỗ trợ (Điện thoại / Zalo)
                      </div>
                      <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white tabular-nums truncate">
                        {DEVELOPER_INFO.phoneDisplay}
                      </div>
                    </div>
                  </div>
                  <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
                </a>

                {/* Website (rendered ONLY when an official URL is actually configured) */}
                {officialWebsite && (
                  <a
                    href={officialWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sm:col-span-2 min-h-[64px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center justify-between gap-3 border border-black/[0.04] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <IconTile tone="sky" size="lg">
                        <IconGlobe className="w-[18px] h-[18px]" />
                      </IconTile>
                      <div className="min-w-0">
                        <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">
                          Website chính thức
                        </div>
                        <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                          {officialWebsite.replace(/^https?:\/\//, '')}
                        </div>
                      </div>
                    </div>
                    <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
                  </a>
                )}
              </div>
            </section>

            {/* 3. Apple Settings-Style Functional Menu List */}
            <section className="space-y-2.5">
              <h3 className="px-2 text-[13px] font-semibold text-[#6E6E73] dark:text-[#8E8E93]">
                Thông tin &amp; Hỗ trợ
              </h3>

              <div className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.04] dark:border-white/[0.08] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {settingsMenuItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSheet(item.id)}
                      className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.04] active:bg-black/[0.05] dark:active:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#008080]"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <IconTile tone={item.tone} size="md">
                          <Icon className="w-[17px] h-[17px]" />
                        </IconTile>
                        <div className="min-w-0">
                          <div className="text-[15px] font-medium text-[#1C1C1E] dark:text-white leading-snug truncate">
                            {item.title}
                          </div>
                          <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] leading-snug truncate">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 4. Copyright Footer */}
            <footer className="pt-2 pb-1 text-center space-y-1 text-[12px] text-[#8E8E93] dark:text-[#8E8E93]">
              <p className="font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
                © 2026 E-SMART POS · {TOS_RELEASE_EDITION}
              </p>
              <p>
                <button
                  type="button"
                  onClick={() => setActiveSheet('terms')}
                  className="text-[#0A4D9E] dark:text-[#38BDF8] font-medium hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A4D9E] rounded"
                >
                  Điều khoản dịch vụ (Phiên bản {TOS_VERSION})
                </button>
              </p>
            </footer>
          </div>

          {/* iOS-Style Detail Modal Sheet */}
          {activeSheet && activeSheetMeta && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="developer-sheet-title"
              onClick={() => setActiveSheet(null)}
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`w-full ${
                  activeSheet === 'terms' ? 'sm:max-w-2xl max-h-[90dvh]' : 'sm:max-w-lg max-h-[85dvh]'
                } flex flex-col rounded-t-[26px] sm:rounded-[26px] bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl border border-black/[0.06] dark:border-white/[0.1] shadow-2xl overflow-hidden animate-chart-reveal`}
              >
                <div
                  aria-hidden="true"
                  className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mt-2.5 sm:hidden shrink-0"
                />
                <div className="px-5 py-3.5 sm:py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconTile tone={activeSheetMeta.tone} size="md">
                      <activeSheetMeta.icon className="w-[17px] h-[17px]" />
                    </IconTile>
                    <h3
                      id="developer-sheet-title"
                      className="text-[16px] font-semibold text-[#1C1C1E] dark:text-white truncate"
                    >
                      {activeSheetMeta.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSheet(null)}
                    aria-label="Đóng cửa sổ"
                    className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-[#3A3A3C] dark:text-[#D1D1D6] flex items-center justify-center hover:bg-black/[0.1] dark:hover:bg-white/[0.16] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A4D9E]"
                  >
                    <IconClose className="w-4 h-4" />
                  </button>
                </div>
                {activeSheet === 'terms' ? (
                  renderSheetContent('terms')
                ) : (
                  <div className="p-5 overflow-y-auto pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
                    {renderSheetContent(activeSheet)}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
