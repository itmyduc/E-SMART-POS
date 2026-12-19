import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  Download,
  History,
  Info,
  Mail,
  Printer,
  QrCode,
  Receipt,
  Share2,
  Wallet,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  AboutSection,
  DeveloperAboutPanel,
} from './components/DeveloperAboutPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PaymentQrPanel } from './components/PaymentQrPanel';
import { QrInputPanel } from './components/QrInputPanel';
import { ReceiptPreview } from './components/ReceiptPreview';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  BackupRecord,
  BackupSettings,
  BackupTriggerType,
  appendActivityLog,
  createBackupSnapshot,
  getSessionBackupPassword,
  loadBackupSettings,
  saveBackupSettings,
} from './utils/backupManager';
import {
  DEFAULT_DRIVER_PROFILE,
  DriverProfile,
  PaperWidth,
  ReceiptData,
  SAMPLE_XANH_SM_JSON,
  createEmptyReceipt,
  parseXanhSMJson,
} from './types/receipt';
import {
  ShareTargetChannel,
  downloadReceiptPNG,
  launchRawBTIntent,
  printViaWebBluetooth,
  shareReceiptImage,
} from './utils/thermalPrinter';
import {
  DEFAULT_PAYMENT_PROFILE,
  PaymentQrProfile,
} from './utils/vietqr';

type ActiveTab = 'create' | 'preview' | 'payment' | 'history' | 'about';

const PROFILE_STORAGE_KEY = 'xanhsm_pos_profile_v1';
const HISTORY_STORAGE_KEY = 'xanhsm_pos_history_v1';
const PAYMENT_QR_STORAGE_KEY = 'xanhsm_pos_payment_qr_v1';

function loadProfile(): DriverProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_DRIVER_PROFILE;
    return { ...DEFAULT_DRIVER_PROFILE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_DRIVER_PROFILE;
  }
}

function loadHistory(): ReceiptData[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadPaymentProfile(): PaymentQrProfile {
  try {
    const raw = localStorage.getItem(PAYMENT_QR_STORAGE_KEY);
    if (!raw) return DEFAULT_PAYMENT_PROFILE;
    return { ...DEFAULT_PAYMENT_PROFILE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PAYMENT_PROFILE;
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [profile, setProfile] = useState<DriverProfile>(() => loadProfile());
  const [paymentProfile, setPaymentProfile] = useState<PaymentQrProfile>(() =>
    loadPaymentProfile()
  );
  const [history, setHistory] = useState<ReceiptData[]>(() => loadHistory());
  const [paperWidth, setPaperWidth] = useState<PaperWidth>(
    () => loadProfile().defaultPaperWidth || '58mm'
  );
  const [receipt, setReceipt] = useState<ReceiptData>(() => {
    const saved = loadHistory();
    if (saved.length > 0) return saved[0];
    try {
      return parseXanhSMJson(SAMPLE_XANH_SM_JSON, 'sample', loadProfile());
    } catch {
      return createEmptyReceipt(loadProfile());
    }
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('create');
  const [aboutSection, setAboutSection] = useState<AboutSection>('overview');
  const [printMessage, setPrintMessage] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [isBluetoothPrinting, setIsBluetoothPrinting] = useState(false);
  const [sharingChannel, setSharingChannel] =
    useState<ShareTargetChannel | null>(null);

  const [backupSettings, setBackupSettings] = useState<BackupSettings>(() =>
    loadBackupSettings()
  );
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupVersionTick, setBackupVersionTick] = useState(0);
  const [backupToast, setBackupToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const isBackingUpRef = useRef(false);
  const hasMountedDataRef = useRef(false);
  const skipNextAutoChangeRef = useRef(false);
  const passwordWarnedRef = useRef(false);
  const latestStateRef = useRef({
    history,
    profile,
    paymentProfile,
    paperWidth,
    backupSettings,
  });

  latestStateRef.current = {
    history,
    profile,
    paymentProfile,
    paperWidth,
    backupSettings,
  };

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage quota errors
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 200)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(
        PAYMENT_QR_STORAGE_KEY,
        JSON.stringify(paymentProfile)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [paymentProfile]);

  useEffect(() => {
    saveBackupSettings(backupSettings);
  }, [backupSettings]);

  useEffect(() => {
    if (!backupToast) return;
    const timer = window.setTimeout(() => setBackupToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [backupToast]);

  const runBackup = useCallback(
    async (
      trigger: BackupTriggerType,
      allowFolderPermissionPrompt = false
    ): Promise<BackupRecord | null> => {
      if (isBackingUpRef.current) return null;

      const snapshot = latestStateRef.current;
      if (
        trigger !== 'manual' &&
        snapshot.backupSettings.passwordProtected &&
        !getSessionBackupPassword()
      ) {
        const msg =
          'Đang bật bảo vệ mật khẩu: mở mục Sao lưu để nhập mật khẩu cho sao lưu tự động.';
        setBackupSettings((prev) => ({
          ...prev,
          lastStatus: 'error',
          lastError: msg,
        }));
        if (!passwordWarnedRef.current) {
          passwordWarnedRef.current = true;
          setBackupToast({ type: 'error', message: msg });
        }
        return null;
      }

      passwordWarnedRef.current = false;
      isBackingUpRef.current = true;
      setIsBackingUp(true);
      setBackupSettings((prev) => ({
        ...prev,
        lastStatus: 'running',
        lastError: null,
      }));

      try {
        const result = await createBackupSnapshot({
          history: snapshot.history,
          driverProfile: snapshot.profile,
          paymentProfile: snapshot.paymentProfile,
          paperWidth: snapshot.paperWidth,
          settings: snapshot.backupSettings,
          trigger,
          allowFolderPermissionPrompt,
        });

        setBackupSettings((prev) => ({
          ...prev,
          lastBackupAt: result.record.createdAt,
          lastTrigger: trigger,
          lastStatus: 'success',
          lastError: null,
        }));
        setBackupVersionTick((v) => v + 1);

        if (trigger === 'scheduled' || trigger === 'overdue_resume') {
          setBackupToast({
            type: 'success',
            message: `Đã tự động sao lưu ${result.record.receiptCount} biên lai (${result.record.fileName}).`,
          });
        }
        return result.record;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Không thể hoàn tất sao lưu dữ liệu.';
        setBackupSettings((prev) => ({
          ...prev,
          lastStatus: 'error',
          lastError: msg,
        }));
        setBackupToast({
          type: 'error',
          message: `Sao lưu thất bại: ${msg}`,
        });
        if (trigger === 'manual') {
          throw err;
        }
        return null;
      } finally {
        isBackingUpRef.current = false;
        setIsBackingUp(false);
      }
    },
    []
  );

  // Automatic overdue check on startup, periodic interval, and app resume
  useEffect(() => {
    const checkDueAndRun = (trigger: 'overdue_resume' | 'scheduled') => {
      const { backupSettings: cfg, history: curHistory } = latestStateRef.current;
      if (!cfg.enabled) return;

      const intervalMs = cfg.intervalDays * 24 * 60 * 60 * 1000;
      const lastTime = cfg.lastBackupAt ? new Date(cfg.lastBackupAt).getTime() : 0;
      const overdue = !lastTime
        ? curHistory.length > 0
        : Date.now() - lastTime >= intervalMs;

      if (overdue) {
        void runBackup(trigger, false);
      }
    };

    const startupTimer = window.setTimeout(() => {
      checkDueAndRun('overdue_resume');
    }, 1500);

    const periodicTimer = window.setInterval(() => {
      checkDueAndRun('scheduled');
    }, 60 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkDueAndRun('overdue_resume');
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(startupTimer);
      window.clearInterval(periodicTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runBackup]);

  // Automatic debounced backup whenever receipts, driver config, VietQR config, or paper width changes
  useEffect(() => {
    if (!hasMountedDataRef.current) {
      hasMountedDataRef.current = true;
      return;
    }

    if (skipNextAutoChangeRef.current) {
      skipNextAutoChangeRef.current = false;
      return;
    }

    const nowIso = new Date().toISOString();
    setBackupSettings((prev) => ({
      ...prev,
      lastDataChangedAt: nowIso,
    }));

    if (!latestStateRef.current.backupSettings.enabled) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (latestStateRef.current.backupSettings.enabled) {
        void runBackup('data_change', false);
      }
    }, 4500);

    return () => window.clearTimeout(timer);
  }, [history, profile, paymentProfile, paperWidth, runBackup]);

  const saveToHistory = (item: ReceiptData) => {
    setHistory((prev) => {
      const deduped = prev.filter((x) => x.id !== item.id);
      return [item, ...deduped].slice(0, 200);
    });
  };

  const handleApplyReceipt = (next: ReceiptData, switchToPreview = false) => {
    setReceipt(next);
    saveToHistory(next);
    appendActivityLog(
      'receipt_created',
      `Tạo/cập nhật biên lai ${next.order_id || next.id} (${next.total_pay_display})`
    );
    setPrintError(null);
    setPrintMessage(null);
    if (switchToPreview) {
      setActiveTab('preview');
    }
  };

  const handleUpdateField = <K extends keyof ReceiptData>(
    field: K,
    value: ReceiptData[K]
  ) => {
    setReceipt((prev) => ({ ...prev, [field]: value }));
  };

  const handleUpdateProfile = (next: DriverProfile) => {
    setProfile(next);
    setPaperWidth(next.defaultPaperWidth);
    appendActivityLog(
      'profile_updated',
      `Cập nhật thông tin tài xế (${next.driverName || 'Chưa đặt tên'})`
    );
  };

  const handleUpdatePaymentProfile = (
    updater:
      | PaymentQrProfile
      | ((prev: PaymentQrProfile) => PaymentQrProfile)
  ) => {
    setPaymentProfile((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      appendActivityLog(
        'payment_updated',
        `Cập nhật cấu hình VietQR (${next.bankName})`
      );
      return next;
    });
  };

  const handleRestoreBackup = (payload: {
    history: ReceiptData[];
    profile?: DriverProfile;
    paymentProfile?: PaymentQrProfile;
    paperWidth?: PaperWidth;
  }) => {
    skipNextAutoChangeRef.current = true;

    setHistory((prev) => {
      const merged: ReceiptData[] = [];
      const seenIds = new Set<string>();
      const seenFingerprints = new Set<string>();

      const makeFingerprint = (item: ReceiptData) => {
        const order = (item.order_id || '').trim().toUpperCase();
        const printedAt = (item.printed_at || '').trim();
        const total = (item.total_pay_display || '').trim();
        return order ? `${order}|${printedAt}|${total}` : '';
      };

      for (const item of [...payload.history, ...prev]) {
        const fp = makeFingerprint(item);
        if (seenIds.has(item.id) || (fp && seenFingerprints.has(fp))) {
          continue;
        }
        seenIds.add(item.id);
        if (fp) seenFingerprints.add(fp);
        merged.push(item);
      }

      return merged.slice(0, 200);
    });

    if (payload.profile) {
      const nextProfile = { ...DEFAULT_DRIVER_PROFILE, ...payload.profile };
      setProfile(nextProfile);
      setPaperWidth(payload.paperWidth || nextProfile.defaultPaperWidth);
    } else if (payload.paperWidth) {
      setPaperWidth(payload.paperWidth);
    }

    if (payload.paymentProfile) {
      setPaymentProfile({ ...DEFAULT_PAYMENT_PROFILE, ...payload.paymentProfile });
    }

    appendActivityLog(
      'restore',
      `Khôi phục dữ liệu (${payload.history.length} biên lai từ bản sao lưu)`
    );
  };

  const handleSystemPrint = () => {
    setPrintError(null);
    setPrintMessage(null);
    saveToHistory(receipt);
    appendActivityLog(
      'receipt_printed',
      `In biên lai ${receipt.order_id || receipt.id} (${paperWidth})`
    );
    window.print();
  };

  const handleRawBTDirect = async () => {
    setPrintError(null);
    setPrintMessage(null);
    try {
      saveToHistory(receipt);
      appendActivityLog(
        'receipt_printed',
        `Gửi lệnh in RawBT biên lai ${receipt.order_id || receipt.id}`
      );
      await launchRawBTIntent(receipt, profile, paperWidth, paymentProfile);
      setPrintMessage(
        'Đã gửi lệnh ESC/POS sang ứng dụng RawBT. Nếu máy chưa cài RawBT, vui lòng dùng nút "In qua hệ thống / RawBT" hoặc cài RawBT từ CH Play.'
      );
    } catch (err) {
      setPrintError(
        err instanceof Error ? err.message : 'Không thể gửi lệnh sang RawBT.'
      );
    }
  };

  const handleBluetoothPrint = async () => {
    setPrintError(null);
    setPrintMessage(null);
    setIsBluetoothPrinting(true);
    try {
      saveToHistory(receipt);
      await printViaWebBluetooth(receipt, profile, paperWidth, paymentProfile);
      appendActivityLog(
        'receipt_printed',
        `In Bluetooth biên lai ${receipt.order_id || receipt.id}`
      );
      setPrintMessage('Đã gửi dữ liệu in tới máy in nhiệt Bluetooth.');
    } catch (err) {
      setPrintError(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối máy in Bluetooth.'
      );
    } finally {
      setIsBluetoothPrinting(false);
    }
  };

  const handleDownloadPng = async () => {
    setPrintError(null);
    setPrintMessage(null);
    try {
      saveToHistory(receipt);
      const res = await downloadReceiptPNG(
        receipt,
        profile,
        paperWidth,
        paymentProfile
      );
      appendActivityLog(
        'receipt_printed',
        `Lưu ảnh biên lai ${receipt.order_id || receipt.id}`
      );
      setPrintMessage(res.message);
    } catch (err) {
      setPrintError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu ảnh hóa đơn vào bộ nhớ máy.'
      );
    }
  };

  const handleShareReceipt = async (channel: ShareTargetChannel) => {
    setPrintError(null);
    setPrintMessage(null);
    setSharingChannel(channel);
    try {
      saveToHistory(receipt);
      const result = await shareReceiptImage(
        channel,
        receipt,
        profile,
        paperWidth,
        paymentProfile
      );
      if (!result.cancelled && result.message) {
        appendActivityLog(
          'receipt_printed',
          `Chia sẻ ảnh biên lai ${receipt.order_id || receipt.id} qua ${channel}`
        );
        setPrintMessage(result.message);
      }
    } catch (err) {
      setPrintError(
        err instanceof Error
          ? err.message
          : 'Không thể chia sẻ hình ảnh hóa đơn.'
      );
    } finally {
      setSharingChannel(null);
    }
  };

  const renderPrinterPanel = () => (
    <div className="space-y-4">
      {/* Paper Width Selector & Title */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Bản xem trước biên lai nhiệt
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {paperWidth === '58mm' ? 'Khổ giấy K57 (58mm)' : 'Khổ giấy K80 (80mm)'}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(['58mm', '80mm'] as PaperWidth[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperWidth(w)}
                className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  paperWidth === w
                    ? 'bg-white text-[#007070] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {w === '58mm' ? 'K57' : 'K80'}
              </button>
            ))}
          </div>
        </div>

        {/* Receipt Roll Stage */}
        <div className="rounded-xl bg-slate-100/90 border border-slate-200/80 py-4 px-2 sm:py-5 sm:px-3">
          <div className="w-full flex justify-center">
            <ReceiptPreview
              receipt={receipt}
              profile={profile}
              paperWidth={paperWidth}
              paymentProfile={paymentProfile}
            />
          </div>
        </div>

        {/* Toggle Show / Hide Payment QR on Print */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-800">
              Mã QR thanh toán khi in
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {paymentProfile.bankName} · {paymentProfile.accountHolder}
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() =>
                handleUpdatePaymentProfile((prev) => ({
                  ...prev,
                  includeQrOnReceipt: false,
                }))
              }
              className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                !paymentProfile.includeQrOnReceipt
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ẩn QR
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdatePaymentProfile((prev) => ({
                  ...prev,
                  includeQrOnReceipt: true,
                }))
              }
              className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                paymentProfile.includeQrOnReceipt
                  ? 'bg-white text-[#007070] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hiện QR
            </button>
          </div>
        </div>

        {/* Print Feedback */}
        {printError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed">
            {printError}
          </div>
        )}
        {printMessage && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900 leading-relaxed">
            {printMessage}
          </div>
        )}

        {/* Primary & Secondary Print Controls */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleSystemPrint}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] active:scale-[0.99] text-white text-sm font-semibold transition-all px-4"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>In biên lai (RawBT / Hệ thống)</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleRawBTDirect}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors px-3"
            >
              <Zap className="w-3.5 h-3.5 text-[#008080] shrink-0" />
              <span className="whitespace-nowrap">Gửi thẳng RawBT</span>
            </button>

            <button
              type="button"
              onClick={handleBluetoothPrint}
              disabled={isBluetoothPrinting}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-medium transition-colors px-3"
            >
              <Bluetooth className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="whitespace-nowrap">
                {isBluetoothPrinting ? 'Đang kết nối...' : 'In Bluetooth'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors px-3"
            >
              <Download className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span className="whitespace-nowrap">Lưu ảnh PNG</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleShareReceipt('zalo')}
              disabled={sharingChannel !== null}
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/60 hover:bg-blue-50 disabled:opacity-60 text-blue-800 text-xs font-semibold transition-colors px-2 sm:px-3"
            >
              <Share2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">
                {sharingChannel === 'zalo' ? 'Đang tạo ảnh...' : 'Chia sẻ Zalo'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleShareReceipt('mail')}
              disabled={sharingChannel !== null}
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold transition-colors px-2 sm:px-3"
            >
              <Mail className="w-3.5 h-3.5 text-[#008080] shrink-0" />
              <span className="truncate">
                {sharingChannel === 'mail' ? 'Đang tạo ảnh...' : 'Gửi qua Mail'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip flex flex-col bg-[#F4F6F6] text-slate-900">
      {/* Top Bar (3-Zone Contract) */}
      <header className="sticky top-0 z-30 w-full pt-[env(safe-area-inset-top)] bg-white/95 backdrop-blur-md border-b border-slate-200 print:hidden">
        <div className="max-w-6xl mx-auto h-12 md:h-16 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('create');
            }}
            className="min-w-0 flex items-center gap-2 font-display text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[#007070] shrink"
          >
            <img
              src="/pwa-192x192.png"
              alt=""
              className="w-7 h-7 rounded-lg shrink-0"
            />
            <span className="truncate">E-SMART POS</span>
          </a>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeTab === 'create' || activeTab === 'preview'
                  ? 'border-[#008080] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Tạo & In biên lai
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('payment')}
              className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeTab === 'payment'
                  ? 'border-[#008080] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              QR thanh toán
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeTab === 'history'
                  ? 'border-[#008080] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Lịch sử ({history.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('about');
                setAboutSection('overview');
              }}
              className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeTab === 'about'
                  ? 'border-[#008080] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Giới thiệu
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <PWAInstallButton
              onOpenInstallTab={() => {
                setActiveTab('about');
                setAboutSection('apk');
              }}
            />
          </div>
        </div>
      </header>

      {/* Offline Status Banner */}
      {!isOnline && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex items-center justify-center gap-2 print:hidden">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            Đang ngoại tuyến — Bạn vẫn có thể quét QR, nhập JSON và in biên lai bình thường.
          </span>
        </div>
      )}

      {/* Auto-Backup Notification Banner */}
      {backupToast && (
        <div
          className={`border-b px-4 py-2 text-xs flex items-center justify-center gap-2 print:hidden ${
            backupToast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-teal-50 border-teal-200 text-teal-900'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{backupToast.message}</span>
          <button
            type="button"
            onClick={() => setBackupToast(null)}
            aria-label="Đóng thông báo sao lưu"
            className="ml-1 p-1 rounded hover:bg-black/5 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:py-8 print:p-0 print:max-w-none">
        {/* Desktop Header Context (Non-sticky) */}
        <div className="hidden md:flex items-end justify-between mb-6 print:hidden">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              E-SMART POS · In biên lai nhiệt
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Khổ K57 (58mm) · Hỗ trợ RawBT, Bluetooth ESC/POS & Quét ảnh AI
            </p>
          </div>
        </div>

        {/* Desktop 2-Column POS Layout */}
        <div className="hidden md:grid md:grid-cols-12 md:gap-7 items-start">
          <div className="md:col-span-7 print:hidden">
            {activeTab === 'payment' ? (
              <PaymentQrPanel
                paymentProfile={paymentProfile}
                driverProfile={profile}
                receipt={receipt}
                paperWidth={paperWidth}
                onUpdatePaymentProfile={handleUpdatePaymentProfile}
              />
            ) : activeTab === 'history' ? (
              <HistoryPanel
                history={history}
                onSelectReceipt={(item) => {
                  setReceipt(item);
                  setActiveTab('create');
                }}
                onDeleteReceipt={(id) =>
                  setHistory((prev) => prev.filter((item) => item.id !== id))
                }
                onClearHistory={() => setHistory([])}
                onNavigateCreate={() => setActiveTab('create')}
              />
            ) : activeTab === 'about' ? (
              <DeveloperAboutPanel
                activeSection={aboutSection}
                onChangeSection={setAboutSection}
                profile={profile}
                paymentProfile={paymentProfile}
                paperWidth={paperWidth}
                history={history}
                backupSettings={backupSettings}
                isBackingUp={isBackingUp}
                backupVersionTick={backupVersionTick}
                onUpdateBackupSettings={setBackupSettings}
                onRunManualBackup={() => runBackup('manual', true)}
                onUpdateProfile={handleUpdateProfile}
                onRestoreBackup={handleRestoreBackup}
              />
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <QrInputPanel
                  receipt={receipt}
                  profile={profile}
                  onApplyReceipt={handleApplyReceipt}
                  onUpdateField={handleUpdateField}
                />
              </div>
            )}
          </div>

          <div className="md:col-span-5 md:sticky md:top-24">
            {renderPrinterPanel()}
          </div>
        </div>

        {/* Mobile Single-Column Ergonomic Thumb Layout */}
        <div className="md:hidden">
          {activeTab === 'create' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <QrInputPanel
                receipt={receipt}
                profile={profile}
                onApplyReceipt={handleApplyReceipt}
                onUpdateField={handleUpdateField}
              />
            </div>
          )}

          {activeTab === 'preview' && renderPrinterPanel()}

          {activeTab === 'payment' && (
            <PaymentQrPanel
              paymentProfile={paymentProfile}
              driverProfile={profile}
              receipt={receipt}
              paperWidth={paperWidth}
              onUpdatePaymentProfile={handleUpdatePaymentProfile}
            />
          )}

          {activeTab === 'history' && (
            <HistoryPanel
              history={history}
              onSelectReceipt={(item) => {
                setReceipt(item);
                setActiveTab('preview');
              }}
              onDeleteReceipt={(id) =>
                setHistory((prev) => prev.filter((item) => item.id !== id))
              }
              onClearHistory={() => setHistory([])}
              onNavigateCreate={() => setActiveTab('create')}
            />
          )}

          {activeTab === 'about' && (
            <DeveloperAboutPanel
              activeSection={aboutSection}
              onChangeSection={setAboutSection}
              profile={profile}
              paymentProfile={paymentProfile}
              paperWidth={paperWidth}
              history={history}
              backupSettings={backupSettings}
              isBackingUp={isBackingUp}
              backupVersionTick={backupVersionTick}
              onUpdateBackupSettings={setBackupSettings}
              onRunManualBackup={() => runBackup('manual', true)}
              onUpdateProfile={handleUpdateProfile}
              onRestoreBackup={handleRestoreBackup}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar (60px height + safe-area inset for Xiaomi gesture bar) */}
      <nav
        aria-label="Điều hướng ứng dụng"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center print:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('create')}
          className={`h-[60px] min-w-0 px-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'create' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <QrCode className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            Tạo mới
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('preview')}
          className={`h-[60px] min-w-0 px-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'preview' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <Receipt className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            In HĐ
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('payment')}
          className={`h-[60px] min-w-0 px-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'payment' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <Wallet className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            QR tiền
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`h-[60px] min-w-0 px-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'history' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <History className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            Lịch sử
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('about')}
          className={`h-[60px] min-w-0 px-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'about' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <Info className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            Giới thiệu
          </span>
        </button>
      </nav>
    </div>
  );
}
