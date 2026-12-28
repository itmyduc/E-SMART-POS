import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BadgePercent,
  Banknote,
  BarChart3,
  Bluetooth,
  Bug,
  Building2,
  Calendar,
  Calendar1,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Camera,
  CameraOff,
  Car,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudCheck,
  CloudOff,
  Code2,
  Copy,
  DatabaseBackup,
  DollarSign,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileImage,
  FileJson,
  FileOutput,
  FileText,
  Filter,
  Flag,
  FolderCheck,
  FolderOpen,
  Gift,
  Globe,
  HardDrive,
  History,
  ImagePlus,
  Infinity as LucideInfinity,
  Info,
  Loader2,
  Lock,
  Mail,
  Map as LucideMap,
  MapPin,
  Maximize2,
  MessageCircle,
  Phone,
  PieChart,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Route,
  ScanText,
  Search,
  Settings,
  Share,
  ShieldCheck,
  Smartphone,
  Square,
  SquarePen,
  Star,
  Sun,
  Trash2,
  TrendingUp,
  Upload,
  User,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react';

/**
 * Centralized Apple iOS 28 / Liquid Glass Icon System for E-SMART POS.
 *
 * Single source of truth for all UI icons:
 * - Unified SF Symbols-inspired fine stroke weights
 * - Consistent rounded line caps & joins
 * - Standardized size tokens and non-shrinking flex alignment
 * - Automatic Light & Dark mode color adaptation via currentColor / glass tokens
 */

export const ICON_STROKE = {
  subtle: 1.45,
  default: 1.65,
  emphasis: 1.85,
  active: 2.05,
} as const;

export const ICON_SIZE = {
  xs: 14,
  sm: 16,
  md: 18,
  lg: 20,
  xl: 24,
  hero: 28,
} as const;

export type IconSizeToken = keyof typeof ICON_SIZE;

export interface AppIconProps extends Omit<LucideProps, 'ref'> {
  /** Uses slightly heavier SF Semibold stroke when true (e.g., active nav tab). */
  active?: boolean;
  /** Optional named size token matching the app's optical grid. */
  sizeToken?: IconSizeToken;
}

export type AppIconComponent = React.FC<AppIconProps>;

function createAppIcon(
  BaseIcon: LucideIcon,
  defaultStroke: number = ICON_STROKE.default,
  displayName?: string
): AppIconComponent {
  const Wrapped: AppIconComponent = ({
    active = false,
    sizeToken,
    size,
    strokeWidth,
    className,
    ...rest
  }) => {
    const resolvedStroke =
      strokeWidth ?? (active ? ICON_STROKE.active : defaultStroke);
    const resolvedSize = size ?? (sizeToken ? ICON_SIZE[sizeToken] : undefined);
    const mergedClassName = className ? `shrink-0 ${className}` : 'shrink-0';
    const hasAccessibleLabel = Boolean(
      rest['aria-label'] || rest['aria-labelledby']
    );

    return (
      <BaseIcon
        size={resolvedSize}
        strokeWidth={resolvedStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden={hasAccessibleLabel ? undefined : true}
        className={mergedClassName}
        {...rest}
      />
    );
  };

  Wrapped.displayName = displayName || BaseIcon.displayName || 'AppIcon';
  return Wrapped;
}

// ---------------------------------------------------------------------------
// Navigation & Structure
// ---------------------------------------------------------------------------
export const IconQrCode = createAppIcon(QrCode, ICON_STROKE.default, 'IconQrCode');
export const IconReceipt = createAppIcon(Receipt, ICON_STROKE.default, 'IconReceipt');
export const IconWallet = createAppIcon(Wallet, ICON_STROKE.default, 'IconWallet');
export const IconHistory = createAppIcon(History, ICON_STROKE.default, 'IconHistory');
export const IconInfo = createAppIcon(Info, ICON_STROKE.default, 'IconInfo');
export const IconChevronLeft = createAppIcon(
  ChevronLeft,
  ICON_STROKE.subtle,
  'IconChevronLeft'
);
export const IconChevronRight = createAppIcon(
  ChevronRight,
  ICON_STROKE.subtle,
  'IconChevronRight'
);
export const IconChevronDown = createAppIcon(
  ChevronDown,
  ICON_STROKE.subtle,
  'IconChevronDown'
);
export const IconClose = createAppIcon(X, ICON_STROKE.default, 'IconClose');

// ---------------------------------------------------------------------------
// Printing, Scanning & Sharing (iOS SF-style)
// ---------------------------------------------------------------------------
export const IconPrinter = createAppIcon(Printer, ICON_STROKE.default, 'IconPrinter');
export const IconBluetooth = createAppIcon(
  Bluetooth,
  ICON_STROKE.default,
  'IconBluetooth'
);
export const IconQuickPrint = createAppIcon(Zap, ICON_STROKE.default, 'IconQuickPrint');
/** Apple iOS SF `square.and.arrow.up` share glyph */
export const IconShare = createAppIcon(Share, ICON_STROKE.default, 'IconShare');
export const IconDownload = createAppIcon(Download, ICON_STROKE.default, 'IconDownload');
export const IconUpload = createAppIcon(Upload, ICON_STROKE.default, 'IconUpload');
export const IconCamera = createAppIcon(Camera, ICON_STROKE.default, 'IconCamera');
export const IconCameraOff = createAppIcon(
  CameraOff,
  ICON_STROKE.default,
  'IconCameraOff'
);
export const IconImagePlus = createAppIcon(
  ImagePlus,
  ICON_STROKE.default,
  'IconImagePlus'
);
/** SF-style document/text OCR recognition icon (replaces cliché sparkles) */
export const IconAiScan = createAppIcon(ScanText, ICON_STROKE.default, 'IconAiScan');
export const IconExpand = createAppIcon(Maximize2, ICON_STROKE.default, 'IconExpand');
export const IconZoomIn = createAppIcon(ZoomIn, ICON_STROKE.default, 'IconZoomIn');
export const IconZoomOut = createAppIcon(ZoomOut, ICON_STROKE.default, 'IconZoomOut');

// ---------------------------------------------------------------------------
// CRUD, Actions & Security
// ---------------------------------------------------------------------------
export const IconSearch = createAppIcon(Search, ICON_STROKE.default, 'IconSearch');
export const IconRefresh = createAppIcon(RefreshCw, ICON_STROKE.default, 'IconRefresh');
export const IconRestore = createAppIcon(RotateCcw, ICON_STROKE.default, 'IconRestore');
export const IconEdit = createAppIcon(SquarePen, ICON_STROKE.default, 'IconEdit');
export const IconDelete = createAppIcon(Trash2, ICON_STROKE.default, 'IconDelete');
export const IconPlus = createAppIcon(Plus, ICON_STROKE.emphasis, 'IconPlus');
export const IconFilter = createAppIcon(Filter, ICON_STROKE.default, 'IconFilter');
export const IconCopy = createAppIcon(Copy, ICON_STROKE.default, 'IconCopy');
export const IconCheck = createAppIcon(Check, ICON_STROKE.emphasis, 'IconCheck');
export const IconCheckSquare = createAppIcon(
  CheckSquare,
  ICON_STROKE.default,
  'IconCheckSquare'
);
export const IconSquare = createAppIcon(Square, ICON_STROKE.default, 'IconSquare');
export const IconEye = createAppIcon(Eye, ICON_STROKE.default, 'IconEye');
export const IconEyeOff = createAppIcon(EyeOff, ICON_STROKE.default, 'IconEyeOff');
export const IconLock = createAppIcon(Lock, ICON_STROKE.default, 'IconLock');
export const IconShield = createAppIcon(
  ShieldCheck,
  ICON_STROKE.default,
  'IconShield'
);

// ---------------------------------------------------------------------------
// Analytics, Trips & Finance (Currency-neutral for VND)
// ---------------------------------------------------------------------------
export const IconPieChart = createAppIcon(PieChart, ICON_STROKE.default, 'IconPieChart');
export const IconBarChart = createAppIcon(BarChart3, ICON_STROKE.default, 'IconBarChart');
export const IconTrend = createAppIcon(TrendingUp, ICON_STROKE.default, 'IconTrend');
export const IconCalendar = createAppIcon(Calendar, ICON_STROKE.default, 'IconCalendar');
export const IconCalendarDay = createAppIcon(
  Calendar1,
  ICON_STROKE.default,
  'IconCalendarDay'
);
export const IconCalendarWeek = createAppIcon(
  CalendarDays,
  ICON_STROKE.default,
  'IconCalendarWeek'
);
export const IconCalendarYear = createAppIcon(
  CalendarClock,
  ICON_STROKE.default,
  'IconCalendarYear'
);
export const IconCalendarClock = createAppIcon(
  CalendarClock,
  ICON_STROKE.default,
  'IconCalendarClock'
);
export const IconAllTime = createAppIcon(
  LucideInfinity,
  ICON_STROKE.default,
  'IconAllTime'
);
export const IconCalendarRange = createAppIcon(
  CalendarRange,
  ICON_STROKE.default,
  'IconCalendarRange'
);
export const IconSun = createAppIcon(Sun, ICON_STROKE.default, 'IconSun');
export const IconClock = createAppIcon(Clock, ICON_STROKE.default, 'IconClock');
export const IconRevenue = createAppIcon(Banknote, ICON_STROKE.default, 'IconRevenue');
export const IconDollar = createAppIcon(DollarSign, ICON_STROKE.default, 'IconDollar');
export const IconGift = createAppIcon(Gift, ICON_STROKE.default, 'IconGift');
export const IconSale = createAppIcon(BadgePercent, ICON_STROKE.default, 'IconSale');
export const IconCar = createAppIcon(Car, ICON_STROKE.default, 'IconCar');
export const IconMap = createAppIcon(LucideMap, ICON_STROKE.default, 'IconMap');
export const IconFlag = createAppIcon(Flag, ICON_STROKE.default, 'IconFlag');
export const IconTrips = createAppIcon(Route, ICON_STROKE.default, 'IconTrips');

// ---------------------------------------------------------------------------
// Files, Storage & System
// ---------------------------------------------------------------------------
export const IconStorage = createAppIcon(HardDrive, ICON_STROKE.default, 'IconStorage');
export const IconArchive = createAppIcon(Archive, ICON_STROKE.default, 'IconArchive');
export const IconFolder = createAppIcon(FolderOpen, ICON_STROKE.default, 'IconFolder');
export const IconFolderCheck = createAppIcon(
  FolderCheck,
  ICON_STROKE.default,
  'IconFolderCheck'
);
export const IconDatabaseBackup = createAppIcon(
  DatabaseBackup,
  ICON_STROKE.default,
  'IconDatabaseBackup'
);
export const IconFileExport = createAppIcon(
  FileOutput,
  ICON_STROKE.default,
  'IconFileExport'
);
export const IconFileText = createAppIcon(FileText, ICON_STROKE.default, 'IconFileText');
export const IconFileJson = createAppIcon(FileJson, ICON_STROKE.default, 'IconFileJson');
export const IconFileImage = createAppIcon(
  FileImage,
  ICON_STROKE.default,
  'IconFileImage'
);
export const IconFileCode = createAppIcon(
  FileCode2,
  ICON_STROKE.default,
  'IconFileCode'
);
export const IconCode = createAppIcon(Code2, ICON_STROKE.default, 'IconCode');
export const IconDevice = createAppIcon(Smartphone, ICON_STROKE.default, 'IconDevice');
export const IconSettings = createAppIcon(Settings, ICON_STROKE.default, 'IconSettings');

// ---------------------------------------------------------------------------
// Connectivity & Status
// ---------------------------------------------------------------------------
export const IconOnline = createAppIcon(Wifi, ICON_STROKE.default, 'IconOnline');
export const IconOffline = createAppIcon(WifiOff, ICON_STROKE.default, 'IconOffline');
export const IconCloudCheck = createAppIcon(
  CloudCheck,
  ICON_STROKE.default,
  'IconCloudCheck'
);
export const IconCloudOff = createAppIcon(
  CloudOff,
  ICON_STROKE.default,
  'IconCloudOff'
);
export const IconLoading = createAppIcon(Loader2, ICON_STROKE.default, 'IconLoading');
export const IconSuccess = createAppIcon(
  CheckCircle2,
  ICON_STROKE.default,
  'IconSuccess'
);
export const IconWarning = createAppIcon(
  AlertTriangle,
  ICON_STROKE.default,
  'IconWarning'
);
export const IconError = createAppIcon(AlertCircle, ICON_STROKE.default, 'IconError');

// ---------------------------------------------------------------------------
// Developer Info, Support & Feedback
// ---------------------------------------------------------------------------
export const IconUser = createAppIcon(User, ICON_STROKE.default, 'IconUser');
export const IconUsers = createAppIcon(Users, ICON_STROKE.default, 'IconUsers');
export const IconUserPlus = createAppIcon(
  UserPlus,
  ICON_STROKE.default,
  'IconUserPlus'
);
export const IconUserCheck = createAppIcon(
  UserCheck,
  ICON_STROKE.default,
  'IconUserCheck'
);
export const IconUserRemove = createAppIcon(
  UserX,
  ICON_STROKE.default,
  'IconUserRemove'
);
export const IconBrand = createAppIcon(Building2, ICON_STROKE.default, 'IconBrand');
export const IconLocation = createAppIcon(MapPin, ICON_STROKE.default, 'IconLocation');
export const IconMail = createAppIcon(Mail, ICON_STROKE.default, 'IconMail');
export const IconPhone = createAppIcon(Phone, ICON_STROKE.default, 'IconPhone');
export const IconMessage = createAppIcon(
  MessageCircle,
  ICON_STROKE.default,
  'IconMessage'
);
export const IconGlobe = createAppIcon(Globe, ICON_STROKE.default, 'IconGlobe');
export const IconBug = createAppIcon(Bug, ICON_STROKE.default, 'IconBug');
export const IconStar = createAppIcon(Star, ICON_STROKE.default, 'IconStar');

// ---------------------------------------------------------------------------
// Liquid Glass Squircle Icon Tile (iOS 28 Settings / Dashboard Badge)
// ---------------------------------------------------------------------------
export type IconTileTone =
  | 'brand'
  | 'neutral'
  | 'blue'
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'red'
  | 'sky';

export type IconTileSize = 'sm' | 'md' | 'lg' | 'xl';

const TILE_TONE_CLASSES: Record<IconTileTone, string> = {
  brand:
    'bg-[#008080]/10 text-[#007070] border-[#008080]/15 dark:bg-[#14B8A6]/18 dark:text-[#5EEAD4] dark:border-[#5EEAD4]/20',
  neutral:
    'bg-[#8E8E93]/10 text-[#48484A] border-black/[0.06] dark:bg-white/[0.09] dark:text-[#D1D1D6] dark:border-white/[0.12]',
  blue:
    'bg-[#007AFF]/10 text-[#007AFF] border-[#007AFF]/15 dark:bg-[#0A84FF]/18 dark:text-[#5AA9FF] dark:border-[#5AA9FF]/20',
  indigo:
    'bg-[#5856D6]/10 text-[#5856D6] border-[#5856D6]/15 dark:bg-[#5E5CE6]/18 dark:text-[#A8A6FF] dark:border-[#A8A6FF]/20',
  emerald:
    'bg-[#34C759]/12 text-[#1E8E3E] border-[#34C759]/18 dark:bg-[#30D158]/18 dark:text-[#6EE792] dark:border-[#6EE792]/20',
  amber:
    'bg-[#FF9500]/12 text-[#C26A00] border-[#FF9500]/18 dark:bg-[#FF9F0A]/18 dark:text-[#FFC062] dark:border-[#FFC062]/20',
  red:
    'bg-[#FF3B30]/10 text-[#D70015] border-[#FF3B30]/15 dark:bg-[#FF453A]/18 dark:text-[#FF857D] dark:border-[#FF857D]/20',
  sky:
    'bg-[#5AC8FA]/14 text-[#0077B6] border-[#5AC8FA]/22 dark:bg-[#64D2FF]/18 dark:text-[#70D7FF] dark:border-[#70D7FF]/22',
};

const TILE_SIZE_CLASSES: Record<IconTileSize, string> = {
  sm: 'w-7 h-7 sm:w-8 sm:h-8 rounded-[10px]',
  md: 'w-8 h-8 rounded-[10px]',
  lg: 'w-9 h-9 rounded-[11px]',
  xl: 'w-10 h-10 rounded-[12px]',
};

interface IconTileProps {
  tone?: IconTileTone;
  size?: IconTileSize;
  flat?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Apple iOS squircle icon badge (supports Flat UI or Liquid Glass style).
 * Adapts automatically between Light Mode and Dark Mode.
 */
export const IconTile: React.FC<IconTileProps> = ({
  tone = 'neutral',
  size = 'md',
  flat = false,
  className = '',
  children,
}) => (
  <span
    className={`inline-flex items-center justify-center shrink-0 border transition-colors ${
      flat
        ? ''
        : 'backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
    } ${TILE_SIZE_CLASSES[size]} ${TILE_TONE_CLASSES[tone]} ${className}`}
  >
    {children}
  </span>
);

// ---------------------------------------------------------------------------
// Semantic Status Indicators
// ---------------------------------------------------------------------------
export type StatusState =
  | 'online'
  | 'offline'
  | 'loading'
  | 'success'
  | 'warning'
  | 'error';

export const StatusDot: React.FC<{
  state: 'online' | 'offline';
  className?: string;
}> = ({ state, className = '' }) => (
  <span
    aria-hidden="true"
    className={`inline-block w-2 h-2 rounded-full shrink-0 ${
      state === 'online'
        ? 'bg-[#34C759] dark:bg-[#30D158]'
        : 'bg-[#8E8E93] dark:bg-[#636366]'
    } ${className}`}
  />
);

export const StatusGlyph: React.FC<{
  state: StatusState;
  sizeToken?: IconSizeToken;
  className?: string;
}> = ({ state, sizeToken = 'sm', className = '' }) => {
  switch (state) {
    case 'online':
      return <StatusDot state="online" className={className} />;
    case 'offline':
      return <StatusDot state="offline" className={className} />;
    case 'loading':
      return (
        <IconLoading
          sizeToken={sizeToken}
          className={`text-[#008080] dark:text-[#5EEAD4] animate-spin ${className}`}
        />
      );
    case 'success':
      return (
        <IconSuccess
          sizeToken={sizeToken}
          className={`text-[#1E8E3E] dark:text-[#30D158] ${className}`}
        />
      );
    case 'warning':
      return (
        <IconWarning
          sizeToken={sizeToken}
          className={`text-[#C26A00] dark:text-[#FF9F0A] ${className}`}
        />
      );
    case 'error':
      return (
        <IconError
          sizeToken={sizeToken}
          className={`text-[#D70015] dark:text-[#FF453A] ${className}`}
        />
      );
  }
};

// ---------------------------------------------------------------------------
// Brand Provider Icons (Official Vector Marks)
// ---------------------------------------------------------------------------
export const IconGoogleDrive: React.FC<{
  className?: string;
  sizeToken?: IconSizeToken;
}> = ({ className, sizeToken = 'md' }) => {
  const px = ICON_SIZE[sizeToken];
  return (
    <svg
      viewBox="0 0 87.3 78"
      width={px}
      height={px}
      fill="none"
      aria-hidden="true"
      className={className ?? 'shrink-0'}
    >
    <path
      d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8H0c0 1.55.4 3.1 1.2 4.5z"
      fill="#0066da"
    />
    <path
      d="M43.65 25 29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5A9.06 9.06 0 0 0 0 53h27.5z"
      fill="#00ac47"
    />
    <path
      d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z"
      fill="#ea4335"
    />
    <path
      d="M43.65 25 57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z"
      fill="#00832d"
    />
    <path
      d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"
      fill="#2684fc"
    />
    <path
      d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z"
      fill="#ffba00"
    />
    </svg>
  );
};

