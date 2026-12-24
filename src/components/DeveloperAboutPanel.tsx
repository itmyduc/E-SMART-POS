import React, { useEffect, useMemo, useState } from 'react';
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
  formatChangelogDateVi,
  getImmediateChangelogSnapshot,
  refreshChangelogHistory,
} from '../utils/changelogManager';
import {
  fetchLocalReleaseMeta,
  getCachedGithubRelease,
  type GithubReleaseInfo,
  type LocalReleaseMeta,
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

  const [changelogState, setChangelogState] = useState<ChangelogLoadResult>(() =>
    getImmediateChangelogSnapshot()
  );
  const [isLoadingChangelog, setIsLoadingChangelog] = useState(false);
  const [liveMeta, setLiveMeta] = useState<LocalReleaseMeta | null>(null);
  const [cachedGhRelease, setCachedGhRelease] =
    useState<GithubReleaseInfo | null>(() => getCachedGithubRelease());

  useEffect(() => {
    let cancelled = false;
    fetchLocalReleaseMeta().then((meta) => {
      if (!cancelled && meta) setLiveMeta(meta);
    });
    const cached = getCachedGithubRelease();
    if (cached) setCachedGhRelease(cached);
    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  const handleReloadChangelog = async () => {
    setIsLoadingChangelog(true);
    try {
      const fresh = await refreshChangelogHistory();
      setChangelogState(fresh);
      const cached = getCachedGithubRelease();
      if (cached) setCachedGhRelease(cached);
    } finally {
      setIsLoadingChangelog(false);
    }
  };

  useEffect(() => {
    if (activeSheet !== 'changelog') return;
    let cancelled = false;
    setIsLoadingChangelog(true);
    refreshChangelogHistory()
      .then((fresh) => {
        if (!cancelled) {
          setChangelogState(fresh);
          const cached = getCachedGithubRelease();
          if (cached) setCachedGhRelease(cached);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingChangelog(false);
        }
      });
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

  const { versionName, buildNumber, apkSizeLabel } = useMemo(() => {
    const parsed = parseDynamicVersionInfo(APK_META.version);
    const bundledBuild =
      parsed.buildNumber !== '—'
        ? Number.parseInt(parsed.buildNumber, 10) || CURRENT_APP_BUILD_NUMBER
        : CURRENT_APP_BUILD_NUMBER;

    const candidates: Array<{
      build: number;
      version: string;
      sizeBytes?: number | null;
    }> = [
      {
        build: bundledBuild,
        version:
          parsed.versionName !== '—'
            ? parsed.versionName
            : CURRENT_APP_VERSION_NAME,
      },
    ];

    if (liveMeta?.versionName && liveMeta?.versionCode) {
      candidates.push({
        build: liveMeta.versionCode,
        version: liveMeta.versionName,
        sizeBytes: liveMeta.apkSizeBytes,
      });
    }

    const topChangelog = changelogState.entries[0];
    if (topChangelog?.versionName && topChangelog?.buildNumber) {
      candidates.push({
        build: topChangelog.buildNumber,
        version: topChangelog.versionName,
      });
    }

    if (
      cachedGhRelease?.status === 'ready' &&
      cachedGhRelease.versionName &&
      cachedGhRelease.buildNumber
    ) {
      candidates.push({
        build: cachedGhRelease.buildNumber,
        version: cachedGhRelease.versionName,
        sizeBytes: cachedGhRelease.apkSizeBytes,
      });
    }

    candidates.sort((a, b) => b.build - a.build);
    const best = candidates[0];
    const bestSizeBytes =
      (cachedGhRelease?.status === 'ready' &&
        cachedGhRelease.buildNumber === best.build &&
        cachedGhRelease.apkSizeBytes) ||
      liveMeta?.apkSizeBytes ||
      best.sizeBytes ||
      0;

    return {
      versionName: best.version,
      buildNumber: String(best.build),
      apkSizeLabel:
        bestSizeBytes > 0
          ? `${(bestSizeBytes / (1024 * 1024)).toFixed(2)} MB`
          : APK_META.sizeLabel,
    };
  }, [cachedGhRelease, changelogState.entries, liveMeta]);

  const officialWebsite = useMemo(() => getConfiguredWebsite(), []);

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
      case 'about': {
        const capabilityIcons = [
          { icon: IconPrinter, tone: 'brand' as IconTileTone },
          { icon: IconQrCode, tone: 'blue' as IconTileTone },
          { icon: IconTrend, tone: 'emerald' as IconTileTone },
          { icon: IconStorage, tone: 'indigo' as IconTileTone },
        ];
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
              {APP_SOLUTIONS.map((item, idx) => {
                const cap = capabilityIcons[idx] || capabilityIcons[0];
                const CapIcon = cap.icon;
                return (
                  <div key={item.index} className="p-3.5 flex items-start gap-3">
                    <IconTile tone={cap.tone} size="md" flat>
                      <CapIcon className="w-4 h-4" />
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
      }

      case 'changelog': {
        const installedBuildNum =
          Number.parseInt(buildNumber, 10) || CURRENT_APP_BUILD_NUMBER;
        const latestEntry = changelogState.entries[0];

        return (
          <div className="space-y-3.5">
            {/* Sync Status & Reload Toolbar */}
            <div className="rounded-[16px] bg-white dark:bg-[#1C1C1E] px-3.5 py-2.5 flex items-center justify-between gap-2.5 border border-black/[0.06] dark:border-white/[0.08]">
              <div className="min-w-0 flex items-center gap-2 text-xs">
                {isLoadingChangelog ? (
                  <>
                    <IconLoading className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4] animate-spin" />
                    <span className="text-[#3A3A3C] dark:text-[#D1D1D6] truncate">
                      Đang cập nhật lịch sử phiên bản...
                    </span>
                  </>
                ) : changelogState.source === 'offline' ? (
                  <>
                    <IconOffline className="w-3.5 h-3.5 text-[#8E8E93]" />
                    <span className="text-[#6E6E73] dark:text-[#AEAEB2] truncate">
                      Ngoại tuyến · Đang hiển thị bản lưu gần nhất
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
                aria-label="Tải lại lịch sử cập nhật"
                title="Tải lại"
                className="min-h-[38px] px-2.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-[#007070] dark:text-[#5EEAD4] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 active:scale-95 transition-all"
              >
                <IconRefresh
                  className={`w-3.5 h-3.5 ${isLoadingChangelog ? 'animate-spin' : ''}`}
                />
                <span>Tải lại</span>
              </button>
            </div>

            {/* Error Banner with Retry Notice */}
            {changelogState.errorMessage && (
              <div className="rounded-[16px] border border-[#FF9500]/30 bg-[#FF9500]/12 px-3.5 py-2.5 text-xs text-[#8F4F00] dark:text-[#FFD699] flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <IconError className="w-4 h-4 text-[#C26A00] dark:text-[#FFC062] mt-0.5 shrink-0" />
                  <div className="min-w-0 leading-relaxed">
                    <div className="font-semibold">
                      Không thể đồng bộ bản mới từ máy chủ
                    </div>
                    <div className="opacity-85">
                      {changelogState.errorMessage} Đang hiển thị dữ liệu lịch sử đã lưu gần nhất.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReloadChangelog}
                  disabled={isLoadingChangelog}
                  className="min-h-[34px] px-2.5 rounded-xl bg-white dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.12] text-[11px] font-semibold text-[#1C1C1E] dark:text-white shrink-0"
                >
                  Thử lại
                </button>
              </div>
            )}

            {/* Empty State Guard */}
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
                  const isCurrentInstalled =
                    entry.buildNumber === installedBuildNum;
                  const isNewerAvailable =
                    entry.buildNumber > installedBuildNum &&
                    latestEntry?.buildNumber === entry.buildNumber;
                  const dateLabel = formatChangelogDateVi(entry.releaseDate);

                  return (
                    <div
                      key={`${entry.versionName}-${entry.buildNumber}`}
                      className="p-4"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white tabular-nums">
                          Phiên bản {entry.versionName} (Build {entry.buildNumber})
                        </h4>
                        <div className="flex items-center gap-2 text-xs">
                          {dateLabel && (
                            <span className="text-[#8E8E93] tabular-nums">
                              {dateLabel}
                            </span>
                          )}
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
                          {!isCurrentInstalled &&
                            !isNewerAvailable &&
                            latestEntry?.buildNumber === entry.buildNumber && (
                              <span className="font-semibold text-[#007070] dark:text-[#5EEAD4]">
                                Mới nhất
                              </span>
                            )}
                        </div>
                      </div>

                      {entry.title && (
                        <div className="mt-1 text-xs font-medium text-[#1C1C1E]/85 dark:text-white/85">
                          {entry.title}
                        </div>
                      )}

                      <ul
                        className={`mt-2 space-y-1.5 text-xs leading-relaxed list-disc pl-4 ${
                          isCurrentInstalled || isNewerAvailable
                            ? 'text-[#3A3A3C] dark:text-[#D1D1D6]'
                            : 'text-[#6E6E73] dark:text-[#AEAEB2]'
                        }`}
                      >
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
              Lịch sử biên lai, cấu hình tài xế và thông tin QR thanh toán được lưu trực tiếp trên thiết bị của bạn (lưu trữ cục bộ, không tự động tải lên máy chủ bên thứ ba).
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
                    Chỉ sử dụng khi bạn chủ động quét mã QR chuyến đi trực tiếp.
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
                    Chỉ dùng để lưu ảnh hóa đơn và đọc/ghi tệp sao lưu JSON theo yêu cầu của bạn.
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
                    Phục vụ kết nối và in biên lai trực tiếp đến máy in nhiệt K57/K80.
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
              <div
                key={pkg.name}
                className="px-4 py-3 flex items-center justify-between gap-3"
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
          <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            <div className="p-3.5 flex items-center gap-3">
              <IconTile tone="brand" size="md" flat>
                <IconUser className="w-4 h-4" />
              </IconTile>
              <div className="min-w-0">
                <div className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2]">
                  Người phụ trách
                </div>
                <div className="text-sm font-semibold text-[#1C1C1E] dark:text-white">
                  {DEVELOPER_INFO.maintainer}
                </div>
                <div className="text-xs text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5">
                  {DEVELOPER_INFO.address}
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
                aria-label="Sao chép email hỗ trợ"
                title="Sao chép email"
                className="min-h-[40px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-95 text-xs font-semibold text-[#1C1C1E] dark:text-white flex items-center gap-1.5 shrink-0 transition-all"
              >
                {copiedField === 'email' ? (
                  <>
                    <IconCheck className="w-3.5 h-3.5 text-[#007070] dark:text-[#5EEAD4]" />
                    <span className="text-[#007070] dark:text-[#5EEAD4]">
                      Đã chép
                    </span>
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
                aria-label="Sao chép số điện thoại"
                title="Sao chép số điện thoại"
                className="min-h-[40px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-95 text-xs font-semibold text-[#1C1C1E] dark:text-white flex items-center gap-1.5 shrink-0 transition-all"
              >
                {copiedField === 'phone' ? (
                  <>
                    <IconCheck className="w-3.5 h-3.5 text-[#007070] dark:text-[#5EEAD4]" />
                    <span className="text-[#007070] dark:text-[#5EEAD4]">
                      Đã chép
                    </span>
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
              và nền tảng Android sẽ tự động đính kèm vào email báo lỗi.
            </div>
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-3.5 space-y-2">
              <label
                htmlFor="bug-summary-input"
                className="block text-xs font-semibold text-[#1C1C1E] dark:text-white"
              >
                Mô tả vấn đề gặp phải
              </label>
              <textarea
                id="bug-summary-input"
                rows={4}
                value={bugSummary}
                onChange={(e) => setBugSummary(e.target.value)}
                placeholder="Ví dụ: màn hình đang thao tác, thông báo lỗi hiển thị..."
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

            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] p-3.5 space-y-2">
              <label
                htmlFor="rating-note-input"
                className="block text-xs font-semibold text-[#1C1C1E] dark:text-white"
              >
                Góp ý thêm (tùy chọn)
              </label>
              <textarea
                id="rating-note-input"
                rows={3}
                value={ratingNote}
                onChange={(e) => setRatingNote(e.target.value)}
                placeholder="Chia sẻ điều bạn thích hoặc muốn cải thiện..."
                className="w-full rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.06] dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-[#1C1C1E] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
          </div>
        );
    }
  };

  const renderSheetFooter = (sheet: InfoSheetId | null): React.ReactNode => {
    switch (sheet) {
      case 'about':
        return (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveSheet('terms')}
              className="min-h-[44px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] border border-black/[0.08] dark:border-white/[0.12] text-xs sm:text-sm font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              <IconFileText className="w-4 h-4 text-[#0A4D9E] dark:text-[#38BDF8]" />
              <span>Điều khoản</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSheet('contact')}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              <IconMessage className="w-4 h-4" />
              <span>Liên hệ</span>
            </button>
          </div>
        );
      case 'contact':
        return (
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={`tel:${DEVELOPER_INFO.phoneRaw}`}
              className="min-h-[44px] px-3 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              <IconPhone className="w-4 h-4" />
              <span className="truncate">Gọi {DEVELOPER_INFO.phoneDisplay}</span>
            </a>
            <a
              href={`mailto:${DEVELOPER_INFO.email}`}
              className="min-h-[44px] px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] border border-black/[0.08] dark:border-white/[0.12] text-[#1C1C1E] dark:text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              <IconMail className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4]" />
              <span>Mở Email</span>
            </a>
          </div>
        );
      case 'bug':
        return (
          <a
            href={bugReportHref}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            <IconMail className="w-4 h-4" />
            <span>Gửi báo cáo qua Email</span>
          </a>
        );
      case 'rate':
        return (
          <a
            href={ratingFeedbackHref}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            <IconMail className="w-4 h-4" />
            <span>Gửi đánh giá qua Email</span>
          </a>
        );
      default:
        return undefined;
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
          <div className="rounded-[24px] bg-[#F2F2F7] dark:bg-[#000000] p-4 sm:p-5 space-y-5 transition-colors duration-200">
            {/* 1. Apple Developer App Identity Header (Flat UI) */}
            <section
              aria-label="Thông tin ứng dụng"
              className="rounded-[20px] bg-white dark:bg-[#1C1C1E] p-5 sm:p-6 text-center border border-black/[0.06] dark:border-white/[0.08]"
            >
              <BrandMark
                size={76}
                label="Logo E-SMART POS"
                className="w-[76px] h-[76px] mx-auto rounded-[18px]"
              />
              <h2 className="mt-3.5 text-[22px] sm:text-2xl font-bold tracking-tight text-[#1C1C1E] dark:text-white text-balance">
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

            {/* Quick Shortcuts to Existing App Sections (Flat UI) */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangeSection('backup')}
                className="min-h-[60px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3 flex items-center justify-between gap-3 text-left border border-black/[0.06] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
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
                className="min-h-[60px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3 flex items-center justify-between gap-3 text-left border border-black/[0.06] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IconTile tone="blue" size="lg" flat>
                    <IconDevice className="w-[18px] h-[18px]" />
                  </IconTile>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#1C1C1E] dark:text-white truncate">
                      Cài APK &amp; Cấu hình
                    </div>
                    <div className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] truncate tabular-nums">
                      v{versionName} · {apkSizeLabel} · {APK_META.targetPackageId}
                    </div>
                  </div>
                </div>
                <IconChevronRight className="w-4 h-4 text-[#C7C7CC] dark:text-[#48484A]" />
              </button>
            </section>

            {/* 2. Thông tin nhà phát triển (Flat iOS Cards) */}
            <section className="space-y-2.5">
              <h3 className="px-2 text-[13px] font-semibold text-[#6E6E73] dark:text-[#8E8E93]">
                Thông tin nhà phát triển
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center gap-3 border border-black/[0.06] dark:border-white/[0.08]">
                  <IconTile tone="brand" size="lg" flat>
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

                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center gap-3 border border-black/[0.06] dark:border-white/[0.08]">
                  <IconTile tone="indigo" size="lg" flat>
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

                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center gap-3 border border-black/[0.06] dark:border-white/[0.08]">
                  <IconTile tone="emerald" size="lg" flat>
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

                <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center gap-3 border border-black/[0.06] dark:border-white/[0.08]">
                  <IconTile tone="neutral" size="lg" flat>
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
                  className="min-h-[64px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center justify-between gap-3 border border-black/[0.06] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconTile tone="blue" size="lg" flat>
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
                  className="min-h-[64px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center justify-between gap-3 border border-black/[0.06] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IconTile tone="brand" size="lg" flat>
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
                    className="sm:col-span-2 min-h-[64px] rounded-[18px] bg-white dark:bg-[#1C1C1E] px-4 py-3.5 flex items-center justify-between gap-3 border border-black/[0.06] dark:border-white/[0.08] hover:bg-[#FAFAFC] dark:hover:bg-[#242426] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <IconTile tone="sky" size="lg" flat>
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

            {/* 3. Apple Settings-Style Functional Menu List (Flat UI) */}
            <section className="space-y-2.5">
              <h3 className="px-2 text-[13px] font-semibold text-[#6E6E73] dark:text-[#8E8E93]">
                Thông tin &amp; Hỗ trợ
              </h3>

              <div className="rounded-[20px] bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.08] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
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
                        <IconTile tone={item.tone} size="md" flat>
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

          {/* Apple iOS Flat Centered Detail Popup */}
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
                <activeSheetMeta.icon className="w-[17px] h-[17px]" />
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
