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
  IconSettings,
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
import { detectAppPlatform } from '../utils/platformDetection';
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
  getCanonicalReleaseId,
  releaseBadgeStore,
} from '../utils/releaseBadgeStore';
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
import { useAppNotify } from './ui/AppNotificationProvider';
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
  maintainer: 'Trung Thông',
  role: 'Nhà phát triển ứng dụng',
  description: 'Phát triển và duy trì hệ sinh thái E-SMART POS.',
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
    title: 'Sao lưu & Cài đặt cập nhật',
    summary: 'Bảo toàn dữ liệu hóa đơn trên thiết bị và cập nhật phiên bản mới nhất.',
    details: 'Vào mục "Sao lưu" để xuất tệp JSON hoặc tải lại dữ liệu khi đổi máy mới. Vào "Cài đặt" để kiểm tra và cập nhật phiên bản mới nhất an toàn.',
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
    a: 'Hoàn toàn KHÔNG. E-SMART POS được đóng gói và ký số bằng Keystore cố định cho gói com.esmartpos.app. Bạn có thể tải và cài đè trực tiếp phiên bản mới từ mục Cài đặt mà toàn bộ lịch sử hóa đơn, danh bạ người đi và cấu hình đều được bảo toàn 100%.',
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
  const notify = useAppNotify();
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
  const [changelogSyncError, setChangelogSyncError] = useState<string | null>(null);
  const [latestGithubRelease, setLatestGithubRelease] =
    useState<GithubLatestReleaseInfo | null>(null);

  const syncChangelogAndGithub = async (isCancelled?: () => boolean) => {
    setIsLoadingChangelog(true);
    setChangelogSyncError(null);
    let githubFailed = false;
    try {
      const [fresh, githubRel] = await Promise.all([
        refreshChangelogHistory(),
        fetchLatestGithubRelease().catch(() => {
          githubFailed = true;
          return null;
        }),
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

      if (fresh.source === 'offline' && githubFailed) {
        setChangelogSyncError('Không thể tải dữ liệu phiên bản mới. Vui lòng thử lại.');
      }
    } catch {
      if (!isCancelled?.()) {
        setChangelogSyncError('Không thể kết nối máy chủ cập nhật.');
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
    notify.success('Đã ghi nhận chấp thuận Điều khoản sử dụng trên thiết bị.', {
      title: 'Đã xác nhận điều khoản',
      icon: <IconShield className="w-5 h-5" />,
      dedupeKey: 'about-tos-confirm',
    });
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
  const officialWebsiteLabel = useMemo(() => {
    if (!officialWebsite) return null;
    try {
      return new URL(officialWebsite).hostname;
    } catch {
      return officialWebsite;
    }
  }, [officialWebsite]);

  const installedBuildNum = Number.parseInt(buildNumber, 10) || CURRENT_APP_BUILD_NUMBER;
  const hasNewGithubUpdate = Boolean(
    latestGithubRelease &&
      compareWithInstalledVersion(latestGithubRelease, {
        versionName,
        versionCode: installedBuildNum,
      }) === 'update-available'
  );

  const handleCopy = async (value: string, field: 'phone' | 'email' | 'repo') => {
    const labelMap: Record<'phone' | 'email' | 'repo', string> = {
      phone: 'số điện thoại hỗ trợ',
      email: 'email hỗ trợ',
      repo: 'địa chỉ GitHub Repository',
    };
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      notify.success(`Đã sao chép ${labelMap[field]} vào bộ nhớ tạm.`, {
        title: 'Đã sao chép',
        icon: <IconCopy className="w-5 h-5" />,
        dedupeKey: `about-copy-${field}`,
      });
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      void notify.error('Không thể truy cập bộ nhớ tạm trên thiết bị này.', {
        title: 'Sao chép thất bại',
        dedupeKey: 'clipboard-err',
      });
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
            <div className="rounded-xl bg-slate-50 dark:bg-[#252528] border border-slate-200/80 dark:border-white/[0.08] p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Hướng dẫn các bước vận hành E-SMART POS từ khâu nhận diện cuốc xe đến in biên lai nhiệt và nhận tiền chuyển khoản VietQR.
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
              {USER_GUIDE_STEPS.map((step) => (
                <div key={step.step} className="p-3.5 sm:p-4 space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-[#008080]/15 text-[#007070] dark:text-[#5EEAD4] text-xs font-bold flex items-center justify-center font-mono">
                      {step.step}
                    </span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {step.title}
                    </h4>
                  </div>
                  <p className="text-xs font-medium text-[#007070] dark:text-[#5EEAD4] pl-8">
                    {step.summary}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pl-8">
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
            <div className="rounded-xl bg-slate-50 dark:bg-[#252528] border border-slate-200/80 dark:border-white/[0.08] p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Các câu hỏi thường gặp trong quá trình in hóa đơn nhiệt, kết nối máy in Bluetooth, sao lưu dữ liệu và cài đặt bản APK mới.
            </div>
            <div className="space-y-2.5">
              {FAQ_ITEMS.map((faq, index) => {
                const isExpanded = expandedFaqIndex === index;
                return (
                  <div
                    key={index}
                    className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] overflow-hidden transition-colors shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedFaqIndex(isExpanded ? null : index)}
                      className="w-full p-3.5 sm:p-4 flex items-start justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02]"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <HelpCircle className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4] mt-0.5 shrink-0" />
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                          {faq.q}
                        </span>
                      </div>
                      <ChevronRight
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          isExpanded ? 'rotate-90' : ''
                        }`}
                      />
                    </button>
                    {isExpanded && (
                      <div className="px-3.5 sm:px-4 pb-3.5 pt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed border-t border-slate-100 dark:border-white/[0.06] pl-9">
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
            <div className="rounded-xl bg-slate-50 dark:bg-[#252528] border border-slate-200/80 dark:border-white/[0.08] p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Đội ngũ kỹ thuật hỗ trợ trực tiếp 24/7 về cài đặt máy in, kết nối Bluetooth, sửa lỗi hóa đơn và chuyển đổi thiết bị.
            </div>

            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
              {/* Hotline */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="brand" size="md" flat className="rounded-xl">
                    <IconPhone className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Hotline kỹ thuật
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white font-mono">
                      {DEVELOPER_INFO.phoneDisplay}
                    </div>
                  </div>
                </div>
                <a
                  href={`tel:${DEVELOPER_INFO.phoneRaw}`}
                  className="px-3 py-1.5 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold shrink-0 active:scale-95 transition-all"
                >
                  Gọi ngay
                </a>
              </div>

              {/* Zalo */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="blue" size="md" flat className="rounded-xl">
                    <MessageCircle className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Hỗ trợ qua Zalo
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white font-mono">
                      {DEVELOPER_INFO.phoneDisplay}
                    </div>
                  </div>
                </div>
                <a
                  href={DEVELOPER_INFO.zaloUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-[#0068FF] hover:bg-[#0054cc] text-white text-xs font-semibold shrink-0 active:scale-95 transition-all"
                >
                  Nhắn Zalo
                </a>
              </div>

              {/* Email */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="emerald" size="md" flat className="rounded-xl">
                    <IconMail className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Hòm thư hỗ trợ
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {DEVELOPER_INFO.email}
                    </div>
                  </div>
                </div>
                <a
                  href={`mailto:${DEVELOPER_INFO.email}?subject=[E-SMART POS] Yêu cầu hỗ trợ kỹ thuật`}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#2C2C2E] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-slate-800 dark:text-slate-100 shrink-0 border border-slate-200/80 dark:border-white/[0.08] active:scale-95 transition-all"
                >
                  Gửi mail
                </a>
              </div>

              {/* GitHub Issue Tracker */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="neutral" size="md" flat className="rounded-xl">
                    <Github className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Theo dõi &amp; Phản hồi mã nguồn
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate font-mono">
                      {DEVELOPER_INFO.githubRepoSlug}
                    </div>
                  </div>
                </div>
                <a
                  href={DEVELOPER_INFO.githubRepoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#2C2C2E] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-slate-800 dark:text-slate-100 shrink-0 border border-slate-200/80 dark:border-white/[0.08] inline-flex items-center gap-1 active:scale-95 transition-all"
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
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-3.5">
                <BrandMark
                  size={52}
                  label="Logo E-SMART POS"
                  className="w-[52px] h-[52px] rounded-xl shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    E-SMART POS
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 truncate">
                    Phiên bản {versionName} · Build {buildNumber}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 dark:text-slate-500 truncate">
                    {APK_META.targetPackageId}
                  </div>
                </div>
              </div>
              <p className="pt-3 border-t border-slate-100 dark:border-white/[0.06] text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {APP_DESCRIPTION}
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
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
                    <IconTile tone={item.tone} size="md" flat className="rounded-xl">
                      <ItemIcon className="w-4 h-4" />
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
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
        const latestEntry = changelogState.entries[0];

        return (
          <div className="space-y-3.5">
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] px-3.5 py-2.5 flex items-center justify-between gap-2.5 border border-slate-200/80 dark:border-white/[0.08] shadow-sm">
              <div className="min-w-0 flex items-center gap-2 text-xs">
                {isLoadingChangelog ? (
                  <>
                    <IconLoading className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4] animate-spin" />
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      Đang đồng bộ lịch sử phiên bản...
                    </span>
                  </>
                ) : changelogState.source === 'offline' ? (
                  <>
                    <IconOffline className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-slate-500 dark:text-slate-400 truncate">
                      Ngoại tuyến · Hiển thị bản lưu gần nhất
                    </span>
                  </>
                ) : (
                  <>
                    <StatusDot state="online" />
                    <span className="text-slate-700 dark:text-slate-300 truncate">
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
                className="min-h-[36px] px-2.5 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-xs font-semibold text-[#007070] dark:text-[#5EEAD4] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 active:scale-95 transition-all border border-slate-200/60 dark:border-white/[0.06]"
              >
                <IconRefresh className={`w-3.5 h-3.5 ${isLoadingChangelog ? 'animate-spin' : ''}`} />
                <span>Tải lại</span>
              </button>
            </div>

            {hasNewGithubUpdate && latestGithubRelease && (
                <div className="rounded-xl border border-[#008080]/30 bg-[#008080]/10 px-3.5 py-3 text-xs text-[#004D4D] dark:text-[#CCFBF1] flex items-center justify-between gap-3 shadow-sm">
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
                      const relId = getCanonicalReleaseId({
                        repository: latestGithubRelease.repository,
                        id: latestGithubRelease.recentReleases?.[0]?.id ?? null,
                        tagName: latestGithubRelease.tagName,
                        versionName: latestGithubRelease.versionName,
                        versionCode: latestGithubRelease.versionCode,
                      });
                      releaseBadgeStore.markViewed(relId);
                      setActiveSheet(null);
                      onChangeSection('apk');
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-[11px] font-semibold shrink-0 active:scale-95 transition-all shadow-sm"
                  >
                    Tải &amp; cập nhật
                  </button>
                </div>
              )}

            {changelogState.entries.length === 0 ? (
              <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] py-8 px-4 text-center space-y-3 text-xs text-slate-500 dark:text-slate-400 shadow-sm">
                <p>Chưa có dữ liệu lịch sử cập nhật phiên bản.</p>
                <button
                  type="button"
                  onClick={handleReloadChangelog}
                  className="min-h-[42px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white font-semibold active:scale-95 transition-all shadow-sm"
                >
                  Tải lịch sử cập nhật
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
                {changelogState.entries.map((entry) => {
                  const isCurrentInstalled = entry.buildNumber === installedBuildNum;
                  const isNewerAvailable =
                    entry.buildNumber > installedBuildNum &&
                    latestEntry?.buildNumber === entry.buildNumber;
                  const dateLabel = formatChangelogDateVi(entry.releaseDate);

                  return (
                    <div key={`${entry.versionName}-${entry.buildNumber}`} className="p-3.5 sm:p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                          Phiên bản {entry.versionName} (Build {entry.buildNumber})
                        </h4>
                        <div className="flex items-center gap-2 text-xs">
                          {dateLabel && <span className="text-slate-400 dark:text-slate-500 tabular-nums">{dateLabel}</span>}
                          {isNewerAvailable && (
                            <span className="font-semibold text-blue-600 dark:text-blue-400">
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
                        <div className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                          {entry.title}
                        </div>
                      )}

                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed list-disc pl-4 text-slate-500 dark:text-slate-400">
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
            <div className="rounded-xl bg-slate-50 dark:bg-[#252528] border border-slate-200/80 dark:border-white/[0.08] p-3.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Lịch sử biên lai, cấu hình tài xế và thông tin QR thanh toán được lưu trữ cục bộ trực tiếp trên thiết bị của bạn. Ứng dụng không thu thập và không tải dữ liệu lên máy chủ bên thứ ba.
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
              <div className="p-3.5 flex items-start gap-3">
                <IconTile tone="blue" size="md" flat className="rounded-xl">
                  <IconCamera className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Quyền Camera
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Chỉ sử dụng khi bạn chủ động quét mã QR chuyến đi trực tiếp từ màn hình thiết bị khác.
                  </p>
                </div>
              </div>
              <div className="p-3.5 flex items-start gap-3">
                <IconTile tone="brand" size="md" flat className="rounded-xl">
                  <IconStorage className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Quyền Bộ nhớ
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Chỉ dùng để lưu ảnh hóa đơn PNG và đọc/ghi tệp sao lưu JSON theo yêu cầu của bạn.
                  </p>
                </div>
              </div>
              <div className="p-3.5 flex items-start gap-3">
                <IconTile tone="indigo" size="md" flat className="rounded-xl">
                  <IconBluetooth className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Quyền Bluetooth
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Phục vụ kết nối và truyền lệnh in biên lai tới máy in nhiệt di động K57/K80.
                  </p>
                </div>
              </div>
            </div>
          </div>
        );

      case 'licenses':
        return (
          <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
            {OPEN_SOURCE_PACKAGES.map((pkg) => (
              <div key={pkg.name} className="px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {pkg.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {pkg.purpose}
                  </div>
                </div>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0">
                  {pkg.license}
                </span>
              </div>
            ))}
          </div>
        );

      case 'contact':
        return (
          <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
            <div className="p-3.5 flex items-center gap-3">
              <IconTile tone="brand" size="md" flat className="rounded-xl shrink-0">
                <IconUser className="w-4 h-4" />
              </IconTile>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Nhà phát triển
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {DEVELOPER_INFO.maintainer}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {DEVELOPER_INFO.role} · {DEVELOPER_INFO.address}
                </div>
              </div>
            </div>

            {officialWebsite && (
              <div className="p-3.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="blue" size="md" flat className="rounded-xl shrink-0">
                    <IconGlobe className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Website chính thức
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {officialWebsiteLabel || officialWebsite}
                    </div>
                  </div>
                </div>
                <a
                  href={officialWebsite}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 shrink-0 border border-slate-200/80 dark:border-white/[0.08] active:scale-95 transition-all"
                >
                  <span>Mở</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            {DEVELOPER_INFO.email && (
              <div className="p-3.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="blue" size="md" flat className="rounded-xl shrink-0">
                    <IconMail className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Email hỗ trợ
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {DEVELOPER_INFO.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(DEVELOPER_INFO.email, 'email')}
                  className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 shrink-0 border border-slate-200/80 dark:border-white/[0.08] active:scale-95 transition-all"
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
            )}

            {DEVELOPER_INFO.phoneRaw && (
              <div className="p-3.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="emerald" size="md" flat className="rounded-xl shrink-0">
                    <IconPhone className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Điện thoại / Zalo
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white tabular-nums">
                      {DEVELOPER_INFO.phoneDisplay}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(DEVELOPER_INFO.phoneRaw, 'phone')}
                  className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 shrink-0 border border-slate-200/80 dark:border-white/[0.08] active:scale-95 transition-all"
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
            )}

            {DEVELOPER_INFO.githubRepoUrl && (
              <div className="p-3.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="neutral" size="md" flat className="rounded-xl shrink-0">
                    <Github className="w-4 h-4" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      GitHub Repository
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white font-mono truncate">
                      {DEVELOPER_INFO.githubRepoSlug}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(DEVELOPER_INFO.githubRepoUrl, 'repo')}
                  className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 shrink-0 border border-slate-200/80 dark:border-white/[0.08] active:scale-95 transition-all"
                >
                  {copiedField === 'repo' ? (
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
            )}
          </div>
        );

      case 'bug':
        return (
          <div className="space-y-3.5">
            <div className="rounded-xl bg-slate-50 dark:bg-[#252528] border border-slate-200/80 dark:border-white/[0.08] p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Thông tin phiên bản{' '}
              <strong className="font-semibold text-slate-900 dark:text-white tabular-nums">
                {versionName} (Build {buildNumber})
              </strong>{' '}
              và nền tảng Android sẽ tự động được đính kèm vào email gửi đến nhà phát triển.
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] p-3.5 sm:p-4 space-y-2 shadow-sm">
              <label
                htmlFor="bug-summary-input"
                className="block text-xs font-semibold text-slate-900 dark:text-white"
              >
                Mô tả sự cố hoặc tình huống phát sinh lỗi
              </label>
              <textarea
                id="bug-summary-input"
                rows={4}
                value={bugSummary}
                onChange={(e) => setBugSummary(e.target.value)}
                placeholder="Ví dụ: Đang in qua Bluetooth thì ngắt kết nối, quét mã QR bị nhòe..."
                className="w-full rounded-xl bg-slate-50 dark:bg-[#252528] border border-slate-200/80 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
          </div>
        );

      case 'rate':
        return (
          <div className="space-y-3.5">
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] p-4 text-center space-y-2.5 shadow-sm">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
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
                          : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] p-3.5 sm:p-4 space-y-2 shadow-sm">
              <label
                htmlFor="rating-note-input"
                className="block text-xs font-semibold text-slate-900 dark:text-white"
              >
                Góp ý &amp; Đề xuất cải tiến (tùy chọn)
              </label>
              <textarea
                id="rating-note-input"
                rows={3}
                value={ratingNote}
                onChange={(e) => setRatingNote(e.target.value)}
                placeholder="Chia sẻ tính năng bạn mong muốn hoặc điều bạn thích nhất..."
                className="w-full rounded-xl bg-slate-50 dark:bg-[#252528] border border-slate-200/80 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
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
              className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 border border-slate-200/80 dark:border-white/[0.08] active:scale-[0.98] transition-all"
            >
              <HelpCircle className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4]" />
              <span>Xem FAQ</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSheet('support')}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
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
              className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 border border-slate-200/80 dark:border-white/[0.08] active:scale-[0.98] transition-all"
            >
              <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Xem hướng dẫn</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSheet('support')}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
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
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
            >
              <IconPhone className="w-4 h-4" />
              <span className="truncate">Gọi {DEVELOPER_INFO.phoneDisplay}</span>
            </a>
            <a
              href={DEVELOPER_INFO.zaloUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-3 rounded-xl bg-[#0068FF] hover:bg-[#0054cc] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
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
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
            >
              <IconPhone className="w-4 h-4" />
              <span className="truncate">Gọi {DEVELOPER_INFO.phoneDisplay}</span>
            </a>
            <a
              href={`mailto:${DEVELOPER_INFO.email}`}
              className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border border-slate-200/80 dark:border-white/[0.08] active:scale-[0.98] transition-all"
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
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-sm"
          >
            <IconMail className="w-4 h-4" />
            <span>Gửi báo cáo qua Email</span>
          </a>
        );
      case 'rate':
        return (
          <a
            href={ratingFeedbackHref}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-sm"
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
              className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-[#2C2C2E] hover:bg-slate-200 dark:hover:bg-[#3A3A3C] text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 border border-slate-200/80 dark:border-white/[0.08] active:scale-[0.98] transition-all"
            >
              <IconFileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Điều khoản</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSheet('contact')}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shadow-sm"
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
      {/* Segmented Sub-Navigation: Tổng quan | Sao lưu | Cài đặt */}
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
          <IconSettings active={activeSection === 'apk'} className="w-4 h-4" />
          <span className="truncate">Cài đặt</span>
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
        /* Unified Overview tab container */
        <div className={`${isSystemDark ? 'dark' : ''} space-y-4 sm:space-y-5 transition-colors duration-200`}>
          {/* A. Developer Profile Card (iOS Modern Developer Profile) */}
          <section
            aria-label="Thông tin nhà phát triển và ứng dụng"
            className="space-y-4"
          >
            {/* Primary Developer Profile Card */}
            <div className="bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 flex items-start gap-3.5 sm:gap-4">
                <BrandMark
                  size={60}
                  label="Biểu tượng thương hiệu E-SMART POS"
                  className="w-[60px] h-[60px] rounded-[16px] shadow-sm ring-1 ring-black/[0.06] dark:ring-white/[0.08] shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[11px] font-semibold tracking-wider text-[#008080] dark:text-[#5EEAD4] uppercase">
                    Nhà phát triển
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                      {DEVELOPER_INFO.brand}
                    </h2>
                    <CheckCircle2
                      className="w-[18px] h-[18px] text-[#008080] dark:text-[#5EEAD4] shrink-0"
                      aria-label="Ứng dụng chính thức"
                    />
                  </div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {DEVELOPER_INFO.maintainer}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-0.5">
                    {DEVELOPER_INFO.description}
                  </p>
                </div>
              </div>

              {/* Clean unboxed status & dynamic version footer strip */}
              <div className="grid grid-cols-2 divide-x divide-slate-200/70 dark:divide-white/[0.06] border-t border-slate-100 dark:border-white/[0.06] bg-slate-50/75 dark:bg-[#252528]/60">
                <div className="px-4 py-3 min-w-0">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Trạng thái ứng dụng
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                    <StatusDot state="online" />
                    <span className="truncate">Đang hoạt động</span>
                  </div>
                </div>

                <div className="px-4 py-3 min-w-0">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Phiên bản hiện tại
                  </div>
                  <div className="mt-0.5 text-xs sm:text-[13px] font-semibold font-mono text-slate-900 dark:text-white tabular-nums truncate">
                    v{versionName} · Build {buildNumber}
                  </div>
                </div>
              </div>
            </div>

            {/* Developer Contact & Information Grouped List (only configured links) */}
            <div className="space-y-2">
              <div className="px-1 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Kênh liên hệ &amp; Thông tin
                </h3>
                {isLoadingChangelog && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#007070] dark:text-[#5EEAD4]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Đang tải...</span>
                  </span>
                )}
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] overflow-hidden divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
                {/* 1. Thông tin nhà phát triển */}
                <button
                  type="button"
                  onClick={() => setActiveSheet('contact')}
                  className="w-full min-h-[56px] px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <IconTile tone="brand" size="md" flat className="rounded-xl shrink-0">
                      <IconUser className="w-[18px] h-[18px]" />
                    </IconTile>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug truncate">
                        Thông tin nhà phát triển
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug truncate mt-0.5">
                        {DEVELOPER_INFO.maintainer} · {DEVELOPER_INFO.address}
                      </div>
                    </div>
                  </div>
                  <IconChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                </button>

                {/* 2. Website chính thức (chỉ hiển thị nếu đã cấu hình) */}
                {officialWebsite && (
                  <a
                    href={officialWebsite}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full min-h-[56px] px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <IconTile tone="blue" size="md" flat className="rounded-xl shrink-0">
                        <IconGlobe className="w-[18px] h-[18px]" />
                      </IconTile>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug truncate">
                          Website chính thức
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug truncate mt-0.5">
                          {officialWebsiteLabel || officialWebsite}
                        </div>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                  </a>
                )}

                {/* 3. Email hỗ trợ (chỉ hiển thị nếu đã cấu hình) */}
                {DEVELOPER_INFO.email && (
                  <a
                    href={`mailto:${DEVELOPER_INFO.email}`}
                    className="w-full min-h-[56px] px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <IconTile tone="emerald" size="md" flat className="rounded-xl shrink-0">
                        <IconMail className="w-[18px] h-[18px]" />
                      </IconTile>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug truncate">
                          Email hỗ trợ
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug truncate mt-0.5">
                          {DEVELOPER_INFO.email}
                        </div>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                  </a>
                )}

                {/* 4. GitHub Repository (chỉ hiển thị nếu đã cấu hình) */}
                {DEVELOPER_INFO.githubRepoUrl && (
                  <a
                    href={DEVELOPER_INFO.githubRepoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full min-h-[56px] px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <IconTile tone="neutral" size="md" flat className="rounded-xl shrink-0">
                        <Github className="w-[18px] h-[18px]" />
                      </IconTile>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug truncate">
                          GitHub Repository
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono leading-snug truncate mt-0.5">
                          {DEVELOPER_INFO.githubRepoSlug}
                        </div>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                  </a>
                )}

                {/* 5. Lịch sử cập nhật phiên bản (với trạng thái loading/lỗi thực tế) */}
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => setActiveSheet('changelog')}
                    className="flex-1 min-w-0 min-h-[56px] px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <IconTile tone="indigo" size="md" flat className="rounded-xl shrink-0">
                        <History className="w-[18px] h-[18px]" />
                      </IconTile>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug truncate">
                          Lịch sử cập nhật phiên bản
                        </div>
                        <div
                          className={`text-xs leading-snug truncate mt-0.5 ${
                            changelogSyncError
                              ? 'text-red-600 dark:text-red-400'
                              : hasNewGithubUpdate
                              ? 'text-[#007070] dark:text-[#5EEAD4] font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isLoadingChangelog
                            ? 'Đang kiểm tra lịch sử cập nhật...'
                            : changelogSyncError
                            ? changelogSyncError
                            : hasNewGithubUpdate && latestGithubRelease
                            ? `Có bản mới ${latestGithubRelease.tagName} · Đang dùng v${versionName}`
                            : `Đang dùng v${versionName} (Build ${buildNumber})`}
                        </div>
                      </div>
                    </div>
                    {isLoadingChangelog ? (
                      <Loader2 className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4] animate-spin shrink-0" />
                    ) : changelogSyncError ? (
                      <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                    ) : (
                      <IconChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                    )}
                  </button>

                  {changelogSyncError && !isLoadingChangelog && (
                    <button
                      type="button"
                      onClick={() => void handleReloadChangelog()}
                      aria-label="Thử tải lại lịch sử cập nhật"
                      title="Thử lại"
                      className="min-h-[44px] min-w-[44px] mr-2 rounded-xl flex items-center justify-center text-[#007070] dark:text-[#5EEAD4] hover:bg-slate-100 dark:hover:bg-[#2C2C2E] active:scale-95 transition-all shrink-0"
                    >
                      <IconRefresh className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Quick Shortcuts: Sao lưu & Cài đặt */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChangeSection('backup')}
              className="min-h-[62px] rounded-2xl bg-white dark:bg-[#1C1C1E] p-3.5 sm:p-4 flex items-center justify-between gap-3 text-left border border-slate-200/80 dark:border-white/[0.08] hover:border-[#008080]/50 hover:bg-slate-50/60 dark:hover:bg-[#242426] active:scale-[0.99] transition-all shadow-sm cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <IconTile tone="brand" size="md" flat className="rounded-xl shrink-0">
                  <IconStorage className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    Sao lưu &amp; Khôi phục
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums mt-0.5">
                    {history.length} biên lai · {backupSettings.enabled ? `Định kỳ ${backupSettings.intervalDays} ngày` : 'Thủ công JSON'}
                  </div>
                </div>
              </div>
              <IconChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onChangeSection('apk')}
              className="min-h-[62px] rounded-2xl bg-white dark:bg-[#1C1C1E] p-3.5 sm:p-4 flex items-center justify-between gap-3 text-left border border-slate-200/80 dark:border-white/[0.08] hover:border-[#008080]/50 hover:bg-slate-50/60 dark:hover:bg-[#242426] active:scale-[0.99] transition-all shadow-sm cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <IconTile tone="blue" size="md" flat className="rounded-xl shrink-0">
                  <IconSettings className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    Cài đặt &amp; Cập nhật
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums mt-0.5">
                    v{versionName} (Build {buildNumber}) ·{' '}
                    {detectAppPlatform().isAndroidApk
                      ? 'GitHub Releases APK'
                      : 'WebAPK, PWA & APK'}
                  </div>
                </div>
              </div>
              <IconChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
            </button>
          </section>

          {/* B. Thông tin & Hỗ trợ (3 Inset Grouped Sections) */}
          <section className="space-y-4">
            {supportMenuGroups.map((group, groupIdx) => (
              <div key={groupIdx} className="space-y-2">
                <h3 className="px-1 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  {group.groupTitle}
                </h3>

                <div className="rounded-2xl bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/[0.08] overflow-hidden divide-y divide-slate-100 dark:divide-white/[0.06] shadow-sm">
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
                        className="w-full min-h-[56px] px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <IconTile tone={item.tone} size="md" flat className="rounded-xl shrink-0">
                            <Icon className="w-4 h-4" />
                          </IconTile>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug truncate">
                              {item.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug truncate mt-0.5">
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
                          <IconChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>

          {/* Footer Copyright */}
          <footer className="pt-2 pb-1 text-center space-y-1 text-xs text-slate-500 dark:text-slate-400">
            <p className="font-medium text-slate-600 dark:text-slate-300">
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
            bodyClassName="bg-slate-50/90 dark:bg-[#121214] p-4 sm:p-5"
            footer={renderSheetFooter(activeSheet)}
          >
            {activeSheet ? renderSheetContent(activeSheet) : null}
          </AppPopup>
        </div>
      )}
    </div>
  );
};
