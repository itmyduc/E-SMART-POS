import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  HelpCircle,
  Headphones,
  PhoneCall,
  ExternalLink,
  Github,
  Globe,
  Calendar,
  Check,
  Copy,
  MessageCircle,
  FileText,
  ShieldCheck,
  Code,
  Star,
  Bug,
  Info,
  History,
  CloudDownload,
  ChevronRight,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Smartphone,
  MapPin,
  Mail,
  User,
  Shield,
  Layers,
  Sparkles,
} from 'lucide-react';
import {
  IconBluetooth,
  IconBrand,
  IconBug,
  IconCamera,
  IconCheck,
  IconChevronRight,
  IconCode,
  IconCopy,
  IconDevice,
  IconError,
  IconFileText,
  IconGlobe,
  IconHistory,
  IconInfo,
  IconLoading,
  IconLocation,
  IconMail,
  IconMessage,
  IconOffline,
  IconPhone,
  IconPrinter,
  IconQrCode,
  IconRefresh,
  IconShield,
  IconStar,
  IconStorage,
  IconTile,
  IconTileTone,
  IconTrend,
  IconUser,
  StatusDot,
  type AppIconComponent,
} from './AppIcons';
import {
  CURRENT_APP_BUILD_NUMBER,
  CURRENT_APP_VERSION_NAME,
} from '../data/changelog';
import {
  ChangelogLoadResult,
  buildChangelogEntryFromRelease,
  formatChangelogDateVi,
  getImmediateChangelogSnapshot,
  mergeChangelogEntries,
  refreshChangelogHistory,
} from '../utils/changelogManager';
import {
  GithubLatestReleaseInfo,
  compareWithInstalledVersion,
  fetchLatestGithubRelease,
  getInstalledAppVersion,
} from '../utils/githubReleases';
import {
  DriverProfile,
  PaperWidth,
  PassengerEntry,
  ReceiptData,
} from '../types/receipt';
import { BackupRecord, BackupSettings } from '../utils/backupManager';
import { PaymentQrProfile } from '../utils/vietqr';
import { APK_META, ApkSetupPanel } from './ApkSetupPanel';
import { BackupRestorePanel } from './BackupRestorePanel';
import { BrandMark } from './BrandLogo';
import { AppPopup } from './ui/AppPopup';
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
  | 'guide'
  | 'faq'
  | 'support'
  | 'bug'
  | 'changelog'
  | 'privacy'
  | 'terms'
  | 'contact'
  | 'licenses'
  | 'rate'
  | 'about';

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
    passengerDirectory?: PassengerEntry[];
    profile?: DriverProfile;
    paymentProfile?: PaymentQrProfile;
    paperWidth?: PaperWidth;
  }) => void;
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
  githubRepoSlug: 'itmyduc/E-SMART-POS',
  githubRepoUrl: 'https://github.com/itmyduc/E-SMART-POS',
  zaloUrl: 'https://zalo.me/0984658462',
  releaseYear: '2025',
  updatedYear: '2026',
  copyright: '© 2025 - 2026 E-SMART POS. All rights reserved.',
};

const APP_DESCRIPTION =
  'Giải pháp quản lý chuyến đi, thống kê doanh thu, in biên lai nhiệt K57/K80 và thanh toán VietQR di động.';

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

const USER_GUIDE_STEPS = [
  {
    step: '01',
    title: 'Nhập thông tin chuyến đi',
    summary: 'Quét mã QR từ camera, chọn ảnh chụp màn hình, hoặc nhập JSON/OCR AI.',
    details: 'Tại màn hình "In hóa đơn", chạm vào "Quét mã QR" hoặc "Chọn ảnh" từ máy. Hệ thống tự động trích xuất thông tin điểm đón, điểm trả, cước phí và thời gian khởi hành.',
  },
  {
    step: '02',
    title: 'Kiểm tra & Gán thông tin khách',
    summary: 'Hiệu chỉnh cước phí, phụ phí, khuyến mại và gắn tên khách từ danh bạ.',
    details: 'Bạn có thể chỉnh sửa cước phí thực nhận, thêm phụ phí cầu đường hoặc gắn tên khách quen từ danh bạ người đi để theo dõi lịch sử chuyến đi dễ dàng.',
  },
  {
    step: '03',
    title: 'In hóa đơn nhiệt K57 / K80',
    summary: 'In nhanh qua ứng dụng RawBT, máy in nhiệt Bluetooth hoặc xuất ảnh PNG.',
    details: 'Chạm "In hóa đơn" để in qua RawBT, chạm "Bluetooth" để kết nối máy in POS cầm tay, hoặc chọn "Zalo" / "Mail" để gửi biên lai điện tử cho hành khách.',
  },
  {
    step: '04',
    title: 'Tạo mã thanh toán VietQR',
    summary: 'Tự động tạo mã QR chuyển khoản đúng số tiền chuyến đi để khách quét.',
    details: 'Chuyển sang tab "VietQR" để xem mã QR ngân hàng động được sinh tự động theo số tiền thực nhận của chuyến đi hiện tại kèm nội dung chuyển khoản.',
  },
  {
    step: '05',
    title: 'Sao lưu & Cập nhật APK',
    summary: 'Bảo toàn dữ liệu hóa đơn trên thiết bị và cập nhật bản mới từ GitHub Releases.',
    details: 'Vào mục "Sao lưu" để xuất tệp JSON hoặc tải lại dữ liệu khi đổi máy mới. Vào "Cài APK" để đồng bộ và cập nhật phiên bản mới nhất an toàn.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Làm thế nào để kết nối máy in nhiệt Bluetooth?',
    a: 'Bật nguồn máy in nhiệt K57/K80 và bật Bluetooth trên điện thoại Android. Ghép đôi máy in trong Cài đặt Bluetooth của Android trước (mã PIN thường là 0000 hoặc 1234). Sau đó trong E-SMART POS, nhấn nút "Bluetooth" tại màn hình Xem trước hóa đơn để kết nối và in.',
  },
  {
    q: 'Ứng dụng RawBT là gì và cài đặt như thế nào?',
    a: 'RawBT là trình điều khiển in nhiệt ESC/POS chuyên nghiệp cho Android. Bạn hãy cài đặt ứng dụng RawBT từ Google Play Store (CH Play), mở RawBT cấu hình máy in một lần. Khi in trong E-SMART POS, chỉ cần nhấn nút "RawBT" là lệnh in sẽ được gửi tự động tức thì.',
  },
  {
    q: 'Cập nhật phiên bản APK mới có bị mất dữ liệu hóa đơn không?',
    a: 'Hoàn toàn KHÔNG. E-SMART POS được đóng gói và ký số bằng Keystore cố định cho gói com.esmartpos.app. Bạn có thể tải và cài đè trực tiếp phiên bản mới từ mục Cài APK mà toàn bộ lịch sử hóa đơn, danh bạ người đi và cấu hình đều được bảo toàn 100%.',
  },
  {
    q: 'Làm thế nào để chuyển toàn bộ dữ liệu sang điện thoại mới?',
    a: 'Trên máy cũ, vào Thông tin > Sao lưu > nhấn "Tải tệp sao lưu (.json)". Gửi tệp này qua Zalo hoặc Google Drive sang điện thoại mới. Trên điện thoại mới, vào mục Sao lưu và chọn "Chọn tệp khôi phục" để nạp lại đầy đủ dữ liệu.',
  },
  {
    q: 'Ứng dụng có thể in và quét QR khi không có mạng Internet không?',
    a: 'Có. E-SMART POS là ứng dụng ngoại tuyến (Offline First). Toàn bộ dữ liệu lưu trên thiết bị của bạn. Bạn vẫn có thể quét ảnh, tạo hóa đơn, in Bluetooth và in RawBT bình thường kể cả khi đang ở khu vực mất sóng.',
  },
  {
    q: 'Tại sao máy báo "Cần cấp quyền cài đặt ứng dụng không xác định"?',
    a: 'Đây là cơ chế bảo mật tiêu chuẩn của Android khi cập nhật file APK trực tiếp từ Assets GitHub Releases. Bạn chỉ cần vào Cài đặt và bật "Cho phép từ nguồn này" cho E-SMART POS, sau đó quay lại ứng dụng nhấn xác nhận cài đặt.',
  },
];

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
}) => {
  const isSystemDark = useSystemDarkMode();
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | 'repo' | null>(null);
  const [activeSheet, setActiveSheet] = useState<InfoSheetId | null>(null);
  const [ratingStars, setRatingStars] = useState<number>(5);
  const [ratingNote, setRatingNote] = useState('');
  const [bugSummary, setBugSummary] = useState('');
  const [expandedFaqIndex, setExpandedFaqIndex] = useState<number | null>(0);
  const [tosAcceptance, setTosAcceptance] = useState<TosAcceptanceRecord | null>(
    () => loadTosAcceptance()
  );
  const [tosJustConfirmed, setTosJustConfirmed] = useState(false);

  const [changelogState, setChangelogState] = useState<ChangelogLoadResult>(() =>
    getImmediateChangelogSnapshot()
  );
  const [isLoadingChangelog, setIsLoadingChangelog] = useState(false);
  const [latestGithubRelease, setLatestGithubRelease] =
    useState<GithubLatestReleaseInfo | null>(null);

  const syncChangelogAndGithub = async (isCancelled?: () => boolean) => {
    setIsLoadingChangelog(true);
    try {
      const [fresh, githubRel] = await Promise.all([
        refreshChangelogHistory(),
        fetchLatestGithubRelease().catch(() => null),
      ]);
      if (isCancelled?.()) return;
      setLatestGithubRelease(githubRel);

      const relEntry = githubRel ? buildChangelogEntryFromRelease(githubRel) : null;
      if (relEntry) {
        setChangelogState({
          ...fresh,
          entries: mergeChangelogEntries({
            cached: fresh.entries,
            remote: [relEntry],
          }),
        });
      } else {
        setChangelogState(fresh);
      }
    } finally {
      if (!isCancelled?.()) {
        setIsLoadingChangelog(false);
      }
    }
  };

  const handleReloadChangelog = async () => {
    await syncChangelogAndGithub();
  };

  useEffect(() => {
    if (activeSheet !== 'changelog') return;
    let cancelled = false;
    void syncChangelogAndGithub(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [activeSheet]);

  const handleConfirmTos = () => {
    const saved = saveTosAcceptance();
    setTosAcceptance(saved);
    setTosJustConfirmed(true);
    window.setTimeout(() => {
      setActiveSheet(null);
      setTosJustConfirmed(false);
    }, 450);
  };

  const { versionName, buildNumber } = useMemo(() => {
    const installed = getInstalledAppVersion();
    return {
      versionName: installed.versionName || CURRENT_APP_VERSION_NAME,
      buildNumber: String(installed.versionCode || CURRENT_APP_BUILD_NUMBER),
    };
  }, []);

  const officialWebsite = useMemo(() => getConfiguredWebsite(), []);

  const handleCopy = async (value: string, field: 'phone' | 'email' | 'repo') => {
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
    `[E-SMART POS v${versionName}] Báo cáo lỗi ứng dụng`,
    `Phiên bản: ${versionName} (Build ${buildNumber})\nGói ứng dụng: ${APK_META.targetPackageId}\nNền tảng: ${DEVELOPER_INFO.platform}\nThiết bị: Android\n\nMô tả chi tiết tình huống gặp lỗi:\n${bugSummary.trim() || '(Nhập mô tả lỗi và các bước xảy ra lỗi tại đây)'}\n`
  );

  const ratingFeedbackHref = buildMailtoHref(
    `[E-SMART POS v${versionName}] Đánh giá ${ratingStars}/5 sao`,
    `Mức đánh giá: ${ratingStars}/5 sao\nPhiên bản: ${versionName} (Build ${buildNumber})\n\nGóp ý & Trải nghiệm của bạn:\n${ratingNote.trim() || '(Chia sẻ trải nghiệm sử dụng hoặc tính năng mong muốn)'}\n`
  );

  // Sheet Meta mapping for AppPopup title & icon
  const ALL_SHEET_META: Record<
    InfoSheetId,
    {
      title: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string; size?: number }>;
      tone: IconTileTone;
    }
  > = {
    guide: {
      title: 'Hướng dẫn sử dụng',
      subtitle: 'Quy trình quét QR, in ấn K57/K80 & VietQR',
      icon: BookOpen,
      tone: 'blue',
    },
    faq: {
      title: 'Câu hỏi thường gặp (FAQ)',
      subtitle: 'Giải đáp thắc mắc về in ấn, kết nối & sao lưu',
      icon: HelpCircle,
      tone: 'brand',
    },
    support: {
      title: 'Hỗ trợ kỹ thuật 24/7',
      subtitle: 'Hotline, Zalo & Hỗ trợ vận hành trực tiếp',
      icon: Headphones,
      tone: 'brand',
    },
    bug: {
      title: 'Báo lỗi ứng dụng',
      subtitle: 'Gửi mô tả lỗi kèm thông số phiên bản qua email',
      icon: Bug,
      tone: 'red',
    },
    changelog: {
      title: 'Lịch sử cập nhật',
      subtitle: `Phiên bản hiện tại v${versionName} (Build ${buildNumber})`,
      icon: History,
      tone: 'indigo',
    },
    privacy: {
      title: 'Chính sách quyền riêng tư',
      subtitle: 'Quyền camera, bộ nhớ và lưu trữ cục bộ',
      icon: ShieldCheck,
      tone: 'emerald',
    },
    terms: {
      title: 'Điều khoản sử dụng',
      subtitle: `Phiên bản ${TOS_VERSION} · ${TOS_RELEASE_EDITION}`,
      icon: FileText,
      tone: 'blue',
    },
    contact: {
      title: 'Thông tin liên hệ',
      subtitle: `${DEVELOPER_INFO.maintainer} · ${DEVELOPER_INFO.email}`,
      icon: PhoneCall,
      tone: 'blue',
    },
    licenses: {
      title: 'Giấy phép mã nguồn mở',
      subtitle: `${OPEN_SOURCE_PACKAGES.length} thư viện mã nguồn mở đang sử dụng`,
      icon: Code,
      tone: 'neutral',
    },
    rate: {
      title: 'Đánh giá ứng dụng',
      subtitle: 'Gửi phản hồi và trải nghiệm sử dụng',
      icon: Star,
      tone: 'amber',
    },
    about: {
      title: 'Giới thiệu ứng dụng',
      subtitle: 'Tổng quan tính năng và giải pháp POS di động',
      icon: Info,
      tone: 'blue',
    },
  };

  const activeSheetMeta = activeSheet ? ALL_SHEET_META[activeSheet] : null;

  const renderSheetContent = (sheet: InfoSheetId) => {
    switch (sheet) {
      case 'guide':
        return (
          <div className="space-y-3.5">
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-4 text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
              Hướng dẫn các bước vận hành E-SMART POS từ khâu nhận diện cuốc xe đến in biên lai nhiệt và nhận tiền chuyển khoản VietQR.
            </div>
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              {USER_GUIDE_STEPS.map((step) => (
                <div key={step.step} className="p-4 space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-[#008080]/15 text-[#007070] dark:text-[#5EEAD4] text-xs font-bold flex items-center justify-center font-mono">
                      {step.step}
                    </span>
                    <h4 className="text-sm font-bold text-[#1C1C1E] dark:text-white">
                      {step.title}
                    </h4>
                  </div>
                  <p className="text-xs font-medium text-[#007070] dark:text-[#5EEAD4] pl-8">
                    {step.summary}
                  </p>
                  <p className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed pl-8">
                    {step.details}
                  </p>
                </div>
              ))}
            </div>
          </div>
        );

      case 'faq':
        return (
          <div className="space-y-3">
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-4 text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
              Các câu hỏi thường gặp trong quá trình in hóa đơn nhiệt, kết nối máy in Bluetooth, sao lưu dữ liệu và cài đặt bản APK mới.
            </div>
            <div className="space-y-2.5">
              {FAQ_ITEMS.map((faq, index) => {
                const isExpanded = expandedFaqIndex === index;
                return (
                  <div
                    key={index}
                    className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] overflow-hidden transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedFaqIndex(isExpanded ? null : index)}
                      className="w-full p-4 flex items-start justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <HelpCircle className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4] mt-0.5 shrink-0" />
                        <span className="text-xs sm:text-sm font-semibold text-[#1C1C1E] dark:text-white leading-snug">
                          {faq.q}
                        </span>
                      </div>
                      <ChevronRight
                        className={`w-4 h-4 text-[#8E8E93] shrink-0 transition-transform ${
                          isExpanded ? 'rotate-90' : ''
                        }`}
                      />
                    </button>
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-1 text-xs text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed border-t border-black/[0.04] dark:border-white/[0.04] pl-10">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );

      case 'support':
        return (
          <div className="space-y-3.5">
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-4 text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
              Đội ngũ kỹ thuật hỗ trợ trực tiếp 24/7 về cài đặt máy in, kết nối Bluetooth, sửa lỗi hóa đơn và chuyển đổi thiết bị.
            </div>

            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              {/* Hotline */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="brand" size="md" flat>
                    <IconPhone className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                      Hotline kỹ thuật
                    </div>
                    <div className="text-sm font-semibold text-[#1C1C1E] dark:text-white font-mono">
                      {DEVELOPER_INFO.phoneDisplay}
                    </div>
                  </div>
                </div>
                <a
                  href={`tel:${DEVELOPER_INFO.phoneRaw}`}
                  className="px-3 py-1.5 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold shrink-0"
                >
                  Gọi ngay
                </a>
              </div>

              {/* Zalo */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="blue" size="md" flat>
                    <MessageCircle className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                      Hỗ trợ qua Zalo
                    </div>
                    <div className="text-sm font-semibold text-[#1C1C1E] dark:text-white font-mono">
                      {DEVELOPER_INFO.phoneDisplay}
                    </div>
                  </div>
                </div>
                <a
                  href={DEVELOPER_INFO.zaloUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
                >
                  Nhắn Zalo
                </a>
              </div>

              {/* Email */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="emerald" size="md" flat>
                    <IconMail className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                      Hòm thư hỗ trợ
                    </div>
                    <div className="text-sm font-medium text-[#1C1C1E] dark:text-white truncate">
                      {DEVELOPER_INFO.email}
                    </div>
                  </div>
                </div>
                <a
                  href={`mailto:${DEVELOPER_INFO.email}?subject=[E-SMART POS] Yêu cầu hỗ trợ kỹ thuật`}
                  className="px-3 py-1.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-[#1C1C1E] dark:text-white shrink-0"
                >
                  Gửi mail
                </a>
              </div>

              {/* GitHub Issue Tracker */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="neutral" size="md" flat>
                    <Github className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                      Theo dõi &amp; Phản hồi mã nguồn
                    </div>
                    <div className="text-sm font-medium text-[#1C1C1E] dark:text-white truncate font-mono">
                      {DEVELOPER_INFO.githubRepoSlug}
                    </div>
                  </div>
                </div>
                <a
                  href={DEVELOPER_INFO.githubRepoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-[#1C1C1E] dark:text-white shrink-0 inline-flex items-center gap-1"
                >
                  <span>Mở</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>
        );

      case 'about':
        return (
          <div className="space-y-4">
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center gap-3.5">
                <BrandMark
                  size={54}
                  label="Logo E-SMART POS"
                  className="w-[54px] h-[54px] rounded-[14px] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-base font-bold text-[#1C1C1E] dark:text-white">
                    E-SMART POS
                  </div>
                  <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums mt-0.5 truncate">
                    Phiên bản {versionName} · Build {buildNumber}
                  </div>
                  <div className="text-[11px] font-mono text-[#8E8E93] truncate">
                    {APK_META.targetPackageId}
                  </div>
                </div>
              </div>
              <p className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] text-xs sm:text-[13px] text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
                {APP_DESCRIPTION}
              </p>
            </div>

            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              {[
                {
                  title: 'In nhiệt K57 & K80 chuyên dụng',
                  description: 'Hỗ trợ RawBT ESC/POS, Bluetooth BLE và xuất ảnh PNG sắc nét tối ưu cho tài xế và điểm bán di động.',
                  icon: IconPrinter,
                  tone: 'brand' as IconTileTone,
                },
                {
                  title: 'Quét QR, OCR AI & JSON',
                  description: 'Nhận diện thông tin chuyến đi nhanh chóng từ camera, ảnh chụp màn hình hoặc dữ liệu có sẵn.',
                  icon: IconQrCode,
                  tone: 'blue' as IconTileTone,
                },
                {
                  title: 'VietQR & Thống kê trực quan',
                  description: 'Tự động sinh mã thanh toán theo từng chuyến đi kèm báo cáo doanh thu, thực nhận và khuyến mại.',
                  icon: IconTrend,
                  tone: 'emerald' as IconTileTone,
                },
                {
                  title: 'Sao lưu & Vận hành ngoại tuyến',
                  description: 'Dữ liệu lưu an toàn trên thiết bị, hỗ trợ sao lưu/khôi phục JSON và cài đặt APK độc lập trên Android.',
                  icon: IconStorage,
                  tone: 'indigo' as IconTileTone,
                },
              ].map((item, idx) => {
                const ItemIcon = item.icon;
                return (
                  <div key={idx} className="p-3.5 flex items-start gap-3">
                    <IconTile tone={item.tone} size="md" flat>
                      <ItemIcon className="w-4 h-4" />
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1C1C1E] dark:text-white">
                        {item.title}
                      </div>
                      <p className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );

      case 'changelog': {
        const installedBuildNum =
          Number.parseInt(buildNumber, 10) || CURRENT_APP_BUILD_NUMBER;
        const latestEntry = changelogState.entries[0];

        return (
          <div className="space-y-3.5">
            <div className="rounded-[16px] bg-white dark:bg-[#1C1C1E] px-3.5 py-2.5 flex items-center justify-between gap-2.5 border border-black/[0.06] dark:border-white/[0.08]">
              <div className="min-w-0 flex items-center gap-2 text-xs">
                {isLoadingChangelog ? (
                  <>
                    <IconLoading className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4] animate-spin" />
                    <span className="text-[#3A3A3C] dark:text-[#D1D1D6] truncate">
                      Đang đồng bộ lịch sử phiên bản...
                    </span>
                  </>
                ) : changelogState.source === 'offline' ? (
                  <>
                    <IconOffline className="w-3.5 h-3.5 text-[#8E8E93]" />
                    <span className="text-[#6E6E73] dark:text-[#AEAEB2] truncate">
                      Ngoại tuyến · Hiển thị bản lưu gần nhất
                    </span>
                  </>
                ) : (
                  <>
                    <StatusDot state="online" />
                    <span className="text-[#3A3A3C] dark:text-[#D1D1D6] truncate">
                      {changelogState.lastSyncedAt
                        ? `Đồng bộ lúc ${new Date(changelogState.lastSyncedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
                        : `Bản cài đặt v${versionName} (Build ${buildNumber})`}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={handleReloadChangelog}
                disabled={isLoadingChangelog}
                title="Tải lại lịch sử"
                className="min-h-[36px] px-2.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-[#007070] dark:text-[#5EEAD4] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 active:scale-95 transition-all"
              >
                <IconRefresh className={`w-3.5 h-3.5 ${isLoadingChangelog ? 'animate-spin' : ''}`} />
                <span>Tải lại</span>
              </button>
            </div>

            {latestGithubRelease &&
              compareWithInstalledVersion(latestGithubRelease, {
                versionName,
                versionCode: installedBuildNum,
              }) === 'update-available' && (
                <div className="rounded-[16px] border border-[#008080]/30 bg-[#008080]/10 px-3.5 py-3 text-xs text-[#004D4D] dark:text-[#CCFBF1] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold">
                      Có bản cập nhật mới {latestGithubRelease.tagName} từ GitHub Releases
                    </div>
                    <div className="opacity-85 truncate">
                      {latestGithubRelease.apkAsset?.name || APK_META.fileName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      onChangeSection('apk');
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-[11px] font-semibold shrink-0"
                  >
                    Tải &amp; cập nhật
                  </button>
                </div>
              )}

            {changelogState.entries.length === 0 ? (
              <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] py-8 px-4 text-center space-y-3 text-xs text-[#6E6E73] dark:text-[#AEAEB2]">
                <p>Chưa có dữ liệu lịch sử cập nhật phiên bản.</p>
                <button
                  type="button"
                  onClick={handleReloadChangelog}
                  className="min-h-[42px] px-4 rounded-xl bg-[#008080] text-white font-semibold"
                >
                  Tải lịch sử cập nhật
                </button>
              </div>
            ) : (
              <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {changelogState.entries.map((entry) => {
                  const isCurrentInstalled = entry.buildNumber === installedBuildNum;
                  const isNewerAvailable =
                    entry.buildNumber > installedBuildNum &&
                    latestEntry?.buildNumber === entry.buildNumber;
                  const dateLabel = formatChangelogDateVi(entry.releaseDate);

                  return (
                    <div key={`${entry.versionName}-${entry.buildNumber}`} className="p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                          Phiên bản {entry.versionName} (Build {entry.buildNumber})
                        </h4>
                        <div className="flex items-center gap-2 text-xs">
                          {dateLabel && <span className="text-[#8E8E93] tabular-nums">{dateLabel}</span>}
                          {isNewerAvailable && (
                            <span className="font-semibold text-[#0A4D9E] dark:text-[#38BDF8]">
                              Bản mới
                            </span>
                          )}
                          {isCurrentInstalled && (
                            <span className="font-semibold text-[#007070] dark:text-[#5EEAD4]">
                              Hiện tại
                            </span>
                          )}
                        </div>
                      </div>

                      {entry.title && (
                        <div className="mt-1 text-xs font-medium text-[#1C1C1E]/85 dark:text-white/85">
                          {entry.title}
                        </div>
                      )}

                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed list-disc pl-4 text-[#6E6E73] dark:text-[#AEAEB2]">
                        {entry.highlights.map((line, lineIdx) => (
                          <li key={lineIdx}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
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
          <div className="space-y-3.5">
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-4 text-xs sm:text-[13px] text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
              Lịch sử biên lai, cấu hình tài xế và thông tin QR thanh toán được lưu trữ cục bộ trực tiếp trên thiết bị của bạn. Ứng dụng không thu thập và không tải dữ liệu lên máy chủ bên thứ ba.
            </div>
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="p-3.5 flex items-start gap-3">
                <IconTile tone="blue" size="md" flat>
                  <IconCamera className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1C1C1E] dark:text-white">
                    Quyền Camera
                  </div>
                  <p className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5 leading-relaxed">
                    Chỉ sử dụng khi bạn chủ động quét mã QR chuyến đi trực tiếp từ màn hình thiết bị khác.
                  </p>
                </div>
              </div>
              <div className="p-3.5 flex items-start gap-3">
                <IconTile tone="brand" size="md" flat>
                  <IconStorage className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1C1C1E] dark:text-white">
                    Quyền Bộ nhớ
                  </div>
                  <p className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5 leading-relaxed">
                    Chỉ dùng để lưu ảnh hóa đơn PNG và đọc/ghi tệp sao lưu JSON theo yêu cầu của bạn.
                  </p>
                </div>
              </div>
              <div className="p-3.5 flex items-start gap-3">
                <IconTile tone="indigo" size="md" flat>
                  <IconBluetooth className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1C1C1E] dark:text-white">
                    Quyền Bluetooth
                  </div>
                  <p className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5 leading-relaxed">
                    Phục vụ kết nối và truyền lệnh in biên lai tới máy in nhiệt di động K57/K80.
                  </p>
                </div>
              </div>
            </div>
          </div>
        );

      case 'licenses':
        return (
          <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {OPEN_SOURCE_PACKAGES.map((pkg) => (
              <div key={pkg.name} className="px-4 py-3 flex items-center justify-between gap-3">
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
          <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            <div className="p-3.5 flex items-center gap-3">
              <IconTile tone="brand" size="md" flat>
                <IconUser className="w-4 h-4" />
              </IconTile>
              <div className="min-w-0">
                <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                  Người phụ trách dự án
                </div>
                <div className="text-sm font-semibold text-[#1C1C1E] dark:text-white">
                  {DEVELOPER_INFO.maintainer}
                </div>
                <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5">
                  {DEVELOPER_INFO.role} · {DEVELOPER_INFO.address}
                </div>
              </div>
            </div>

            <div className="p-3.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <IconTile tone="blue" size="md" flat>
                  <IconMail className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                    Email hỗ trợ
                  </div>
                  <div className="text-sm font-medium text-[#1C1C1E] dark:text-white truncate">
                    {DEVELOPER_INFO.email}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(DEVELOPER_INFO.email, 'email')}
                className="min-h-[38px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-[#1C1C1E] dark:text-white flex items-center gap-1.5 shrink-0"
              >
                {copiedField === 'email' ? (
                  <>
                    <IconCheck className="w-3.5 h-3.5 text-[#007070] dark:text-[#5EEAD4]" />
                    <span className="text-[#007070] dark:text-[#5EEAD4]">Đã chép</span>
                  </>
                ) : (
                  <>
                    <IconCopy className="w-3.5 h-3.5" />
                    <span>Chép</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-3.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <IconTile tone="emerald" size="md" flat>
                  <IconPhone className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                    Điện thoại / Zalo
                  </div>
                  <div className="text-sm font-medium text-[#1C1C1E] dark:text-white tabular-nums">
                    {DEVELOPER_INFO.phoneDisplay}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(DEVELOPER_INFO.phoneRaw, 'phone')}
                className="min-h-[38px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-[#1C1C1E] dark:text-white flex items-center gap-1.5 shrink-0"
              >
                {copiedField === 'phone' ? (
                  <>
                    <IconCheck className="w-3.5 h-3.5 text-[#007070] dark:text-[#5EEAD4]" />
                    <span className="text-[#007070] dark:text-[#5EEAD4]">Đã chép</span>
                  </>
                ) : (
                  <>
                    <IconCopy className="w-3.5 h-3.5" />
                    <span>Chép</span>
                  </>
                )}
              </button>
            </div>
          </div>
        );

      case 'bug':
        return (
          <div className="space-y-3.5">
            <div className="rounded-[16px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-3.5 text-xs text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
              Thông tin phiên bản{' '}
              <strong className="font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                {versionName} (Build {buildNumber})
              </strong>{' '}
              và nền tảng Android sẽ tự động được đính kèm vào email gửi đến nhà phát triển.
            </div>
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-3.5 space-y-2">
              <label
                htmlFor="bug-summary-input"
                className="block text-xs font-semibold text-[#1C1C1E] dark:text-white"
              >
                Mô tả sự cố hoặc tình huống phát sinh lỗi
              </label>
              <textarea
                id="bug-summary-input"
                rows={4}
                value={bugSummary}
                onChange={(e) => setBugSummary(e.target.value)}
                placeholder="Ví dụ: Đang in qua Bluetooth thì ngắt kết nối, quét mã QR bị nhòe..."
                className="w-full rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.06] dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-[#1C1C1E] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
          </div>
        );

      case 'rate':
        return (
          <div className="space-y-3.5">
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-4 text-center space-y-2.5">
              <div className="text-sm font-semibold text-[#1C1C1E] dark:text-white">
                Mức độ hài lòng với E-SMART POS
              </div>
              <div className="inline-flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`${star} sao`}
                    onClick={() => setRatingStars(star)}
                    className="w-11 h-11 rounded-xl flex items-center justify-center transition-transform active:scale-90"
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

            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-3.5 space-y-2">
              <label
                htmlFor="rating-note-input"
                className="block text-xs font-semibold text-[#1C1C1E] dark:text-white"
              >
                Góp ý &amp; Đề xuất cải tiến (tùy chọn)
              </label>
              <textarea
                id="rating-note-input"
                rows={3}
                value={ratingNote}
                onChange={(e) => setRatingNote(e.target.value)}
                placeholder="Chia sẻ tính năng bạn mong muốn hoặc điều bạn thích nhất..."
                className="w-full rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.06] dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-[#1C1C1E] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
          </div>
        );
    }
  };

  const renderSheetFooter = (sheet: InfoSheetId | null): React.ReactNode => {
    switch (sheet) {
      case 'guide':
        return (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveSheet('faq')}
              className="min-h-[44px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs sm:text-sm font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center gap-1.5 transition-all"
            >
              <HelpCircle className="w-4 h-4 text-[#008080]" />
              <span>Xem FAQ</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSheet('support')}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <Headphones className="w-4 h-4" />
              <span>Cần hỗ trợ</span>
            </button>
          </div>
        );
      case 'faq':
        return (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveSheet('guide')}
              className="min-h-[44px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs sm:text-sm font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center gap-1.5 transition-all"
            >
              <BookOpen className="w-4 h-4 text-[#0A4D9E]" />
              <span>Xem hướng dẫn</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSheet('support')}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <Headphones className="w-4 h-4" />
              <span>Hỗ trợ 24/7</span>
            </button>
          </div>
        );
      case 'support':
        return (
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={`tel:${DEVELOPER_INFO.phoneRaw}`}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <IconPhone className="w-4 h-4" />
              <span className="truncate">Gọi {DEVELOPER_INFO.phoneDisplay}</span>
            </a>
            <a
              href={DEVELOPER_INFO.zaloUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Nhắn Zalo</span>
            </a>
          </div>
        );
      case 'contact':
        return (
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={`tel:${DEVELOPER_INFO.phoneRaw}`}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <IconPhone className="w-4 h-4" />
              <span className="truncate">Gọi {DEVELOPER_INFO.phoneDisplay}</span>
            </a>
            <a
              href={`mailto:${DEVELOPER_INFO.email}`}
              className="min-h-[44px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[#1C1C1E] dark:text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <IconMail className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4]" />
              <span>Gửi Email</span>
            </a>
          </div>
        );
      case 'bug':
        return (
          <a
            href={bugReportHref}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-sm"
          >
            <IconMail className="w-4 h-4" />
            <span>Gửi báo cáo qua Email</span>
          </a>
        );
      case 'rate':
        return (
          <a
            href={ratingFeedbackHref}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-sm"
          >
            <IconMail className="w-4 h-4" />
            <span>Gửi đánh giá qua Email</span>
          </a>
        );
      case 'about':
        return (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveSheet('terms')}
              className="min-h-[44px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs sm:text-sm font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center gap-1.5 transition-all"
            >
              <IconFileText className="w-4 h-4 text-[#0A4D9E] dark:text-[#38BDF8]" />
              <span>Điều khoản</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSheet('contact')}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <IconMessage className="w-4 h-4" />
              <span>Liên hệ</span>
            </button>
          </div>
        );
      default:
        return undefined;
    }
  };

  // Grouped Menu List Configuration
  const supportMenuGroups: Array<{
    groupTitle: string;
    items: Array<{
      id?: InfoSheetId;
      action?: () => void;
      title: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string; size?: number }>;
      tone: IconTileTone;
      badge?: string;
    }>;
  }> = [
    {
      groupTitle: 'Hướng dẫn & Cập nhật',
      items: [
        {
          id: 'guide',
          title: 'Hướng dẫn sử dụng',
          subtitle: 'Quy trình quét QR, in ấn K57/K80 & VietQR',
          icon: BookOpen,
          tone: 'blue',
        },
        {
          id: 'faq',
          title: 'Câu hỏi thường gặp (FAQ)',
          subtitle: 'Giải đáp lỗi in, Bluetooth, sao lưu & APK',
          icon: HelpCircle,
          tone: 'brand',
        },
        {
          action: () => onChangeSection('apk'),
          title: 'Kiểm tra phiên bản mới',
          subtitle: 'Đồng bộ GitHub Releases & Tải APK chính thức',
          icon: CloudDownload,
          tone: 'emerald',
          badge: 'Cập nhật',
        },
        {
          id: 'changelog',
          title: 'Lịch sử cập nhật (Changelog)',
          subtitle: `Phiên bản hiện tại v${versionName} (Build ${buildNumber})`,
          icon: History,
          tone: 'indigo',
        },
      ],
    },
    {
      groupTitle: 'Hỗ trợ kỹ thuật & Phản hồi',
      items: [
        {
          id: 'support',
          title: 'Hỗ trợ kỹ thuật 24/7',
          subtitle: 'Hotline, Zalo & Hỗ trợ vận hành trực tiếp',
          icon: Headphones,
          tone: 'brand',
        },
        {
          id: 'bug',
          title: 'Báo lỗi ứng dụng',
          subtitle: 'Gửi thông tin lỗi trực tiếp đến nhà phát triển',
          icon: Bug,
          tone: 'red',
        },
        {
          id: 'rate',
          title: 'Đánh giá ứng dụng',
          subtitle: 'Gửi phản hồi và trải nghiệm sử dụng',
          icon: Star,
          tone: 'amber',
        },
        {
          id: 'contact',
          title: 'Thông tin liên hệ',
          subtitle: `${DEVELOPER_INFO.maintainer} · ${DEVELOPER_INFO.phoneDisplay}`,
          icon: PhoneCall,
          tone: 'blue',
        },
      ],
    },
    {
      groupTitle: 'Chính sách & Bản quyền',
      items: [
        {
          id: 'terms',
          title: 'Điều khoản sử dụng',
          subtitle:
            tosAcceptance?.accepted && tosAcceptance.version === TOS_VERSION
              ? `Đã đồng ý · Phiên bản ${TOS_VERSION} · ${TOS_RELEASE_EDITION}`
              : `Phiên bản ${TOS_VERSION} · Hiệu lực ${TOS_EFFECTIVE_DATE} · Miễn phí`,
          icon: FileText,
          tone: 'blue',
        },
        {
          id: 'privacy',
          title: 'Chính sách quyền riêng tư',
          subtitle: 'Bảo mật dữ liệu, Camera & Lưu trữ cục bộ',
          icon: ShieldCheck,
          tone: 'emerald',
        },
        {
          id: 'licenses',
          title: 'Giấy phép mã nguồn mở',
          subtitle: `${OPEN_SOURCE_PACKAGES.length} thư viện mã nguồn mở đang sử dụng`,
          icon: Code,
          tone: 'neutral',
        },
      ],
    },
  ];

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
        /* Scoped Auto Light / Dark Mode container for Developer Information */
        <div
          className={`${
            isSystemDark ? 'dark' : ''
          } rounded-[28px] transition-colors duration-200`}
          style={{
            fontFamily:
              '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Be Vietnam Pro", system-ui, sans-serif',
          }}
        >
          <div className="rounded-[24px] bg-[#F2F2F7] dark:bg-[#000000] p-4 sm:p-5 space-y-5 transition-colors duration-200">
            {/* A. Developer Profile Card (Thẻ hồ sơ nhà phát triển cao cấp) */}
            <section
              aria-label="Hồ sơ nhà phát triển và ứng dụng"
              className="relative overflow-hidden rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_4px_20px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-4"
            >
              {/* Header: BrandMark + Tên ứng dụng + Trạng thái */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <BrandMark
                    size={68}
                    label="Logo E-SMART POS"
                    className="w-[68px] h-[68px] rounded-[18px] shadow-sm shrink-0"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1C1C1E] dark:text-white">
                        {DEVELOPER_INFO.brand}
                      </h2>
                      <span title="Xác thực chính thức" className="inline-flex text-[#008080] dark:text-[#5EEAD4]">
                        <CheckCircle2 className="w-5 h-5 fill-[#008080]/15" />
                      </span>
                    </div>
                    <p className="text-xs sm:text-[13px] text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5 leading-snug">
                      {APP_DESCRIPTION}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5">
                    <StatusDot state="online" />
                    <span>Hoạt động</span>
                  </span>
                  <span className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-[#2C2C2E] border border-black/[0.06] dark:border-white/[0.08] text-slate-800 dark:text-slate-200 text-xs font-mono font-semibold tabular-nums">
                    v{versionName}
                  </span>
                </div>
              </div>

              {/* Developer Details Box */}
              <div className="rounded-[18px] bg-[#F2F2F7]/70 dark:bg-[#2C2C2E]/60 border border-black/[0.04] dark:border-white/[0.06] p-4 space-y-2.5 text-xs text-[#3A3A3C] dark:text-[#D1D1D6]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.06] pb-2.5">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4]" />
                    <span className="font-semibold text-sm text-[#1C1C1E] dark:text-white">
                      {DEVELOPER_INFO.maintainer}
                    </span>
                    <span className="text-[11px] text-[#8E8E93] dark:text-[#AEAEB2]">
                      ({DEVELOPER_INFO.role})
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-[#6E6E73] dark:text-[#AEAEB2]">
                    Build {buildNumber} · {APK_META.targetPackageId}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
                  <div className="flex items-center gap-2 text-[#6E6E73] dark:text-[#AEAEB2]">
                    <MapPin className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" />
                    <span className="truncate">{DEVELOPER_INFO.address}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[#6E6E73] dark:text-[#AEAEB2]">
                    <Calendar className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" />
                    <span>Phát hành: {DEVELOPER_INFO.releaseYear} · Cập nhật: {DEVELOPER_INFO.updatedYear}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[#6E6E73] dark:text-[#AEAEB2]">
                    <Shield className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" />
                    <span>{DEVELOPER_INFO.copyright}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[#6E6E73] dark:text-[#AEAEB2]">
                    <Github className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" />
                    <span className="font-mono truncate">{DEVELOPER_INFO.githubRepoSlug} (Private)</span>
                  </div>
                </div>
              </div>

              {/* Direct Interactive Action Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <a
                  href={`tel:${DEVELOPER_INFO.phoneRaw}`}
                  className="min-h-[42px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
                >
                  <IconPhone className="w-3.5 h-3.5" />
                  <span className="truncate">Gọi {DEVELOPER_INFO.phoneDisplay}</span>
                </a>

                <a
                  href={DEVELOPER_INFO.zaloUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[42px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Nhắn Zalo</span>
                </a>

                <a
                  href={`mailto:${DEVELOPER_INFO.email}`}
                  className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-[#3A3A3C] text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
                >
                  <IconMail className="w-3.5 h-3.5 text-[#008080]" />
                  <span>Email</span>
                </a>

                <a
                  href={DEVELOPER_INFO.githubRepoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-black dark:bg-[#3A3A3C] text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
                >
                  <Github className="w-3.5 h-3.5" />
                  <span>GitHub</span>
                </a>
              </div>
            </section>

            {/* Quick Shortcuts: Sao lưu & Cài APK */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangeSection('backup')}
                className="min-h-[64px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center justify-between gap-3 text-left border border-black/[0.06] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all shadow-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="brand" size="lg" flat>
                    <IconStorage className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                      Sao lưu &amp; Khôi phục
                    </div>
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] truncate tabular-nums">
                      {history.length} biên lai · {backupSettings.enabled ? `Định kỳ ${backupSettings.intervalDays} ngày` : 'Thủ công JSON'}
                    </div>
                  </div>
                </div>
                <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
              </button>

              <button
                type="button"
                onClick={() => onChangeSection('apk')}
                className="min-h-[64px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center justify-between gap-3 text-left border border-black/[0.06] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all shadow-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="blue" size="lg" flat>
                    <IconDevice className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                      Cài APK &amp; Cập nhật
                    </div>
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] truncate tabular-nums">
                      v{versionName} (Build {buildNumber}) · GitHub Releases
                    </div>
                  </div>
                </div>
                <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
              </button>
            </section>

            {/* B. Thông tin & Hỗ trợ (3 Inset Grouped Sections) */}
            <section className="space-y-4">
              {supportMenuGroups.map((group, groupIdx) => (
                <div key={groupIdx} className="space-y-2">
                  <h3 className="px-2 text-[12px] font-bold text-[#6E6E73] dark:text-[#8E8E93] uppercase tracking-wider">
                    {group.groupTitle}
                  </h3>

                  <div className="rounded-[20px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08] shadow-[0_2px_12px_rgba(0,0,0,0.02)]">
                    {group.items.map((item, itemIdx) => {
                      const Icon = item.icon;
                      const handleItemClick = () => {
                        if (item.action) {
                          item.action();
                        } else if (item.id) {
                          setActiveSheet(item.id);
                        }
                      };

                      return (
                        <button
                          key={itemIdx}
                          type="button"
                          onClick={handleItemClick}
                          className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] active:bg-black/[0.04] dark:active:bg-white/[0.06] transition-colors"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <IconTile tone={item.tone} size="md" flat>
                              <Icon className="w-[18px] h-[18px]" />
                            </IconTile>
                            <div className="min-w-0">
                              <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white leading-snug truncate">
                                {item.title}
                              </div>
                              <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] leading-snug truncate">
                                {item.subtitle}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {item.badge && (
                              <span className="px-2 py-0.5 rounded-md bg-[#008080]/10 text-[#007070] dark:text-[#5EEAD4] text-[10px] font-bold">
                                {item.badge}
                              </span>
                            )}
                            <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>

            {/* Footer Copyright */}
            <footer className="pt-3 pb-1 text-center space-y-1 text-[12px] text-[#8E8E93] dark:text-[#8E8E93]">
              <p className="font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
                {DEVELOPER_INFO.copyright} · {TOS_RELEASE_EDITION}
              </p>
              <p>
                Phát triển và duy trì bởi{' '}
                <button
                  type="button"
                  onClick={() => setActiveSheet('contact')}
                  className="font-semibold text-[#008080] dark:text-[#5EEAD4] hover:underline"
                >
                  {DEVELOPER_INFO.maintainer}
                </button>
              </p>
            </footer>
          </div>

          {/* Interactive Modal Popup for Detailed Sections */}
          <AppPopup
            isOpen={Boolean(activeSheet && activeSheetMeta)}
            onClose={() => setActiveSheet(null)}
            variant="center"
            surface="flat"
            size={activeSheet === 'terms' ? '2xl' : 'lg'}
            zIndexClass="z-50"
            title={activeSheetMeta?.title}
            subtitle={activeSheetMeta?.subtitle}
            icon={
              activeSheetMeta ? (
                <activeSheetMeta.icon className="w-[18px] h-[18px]" />
              ) : undefined
            }
            iconTone={activeSheetMeta?.tone || 'brand'}
            scrollableBody={activeSheet !== 'terms'}
            bodyClassName="bg-[#F2F2F7] dark:bg-[#000000] p-4 sm:p-5"
            footer={renderSheetFooter(activeSheet)}
          >
            {activeSheet ? renderSheetContent(activeSheet) : null}
          </AppPopup>
        </div>
      )}
    </div>
  );
};
