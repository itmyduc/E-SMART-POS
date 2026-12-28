import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconBluetooth,
  IconChevronLeft,
  IconCloudCheck,
  IconDownload,
  IconHistory,
  IconInfo,
  IconLoading,
  IconMail,
  IconOffline,
  IconOnline,
  IconPrinter,
  IconQrCode,
  IconQuickPrint,
  IconReceipt,
  IconShield,
  IconShare,
  IconWallet,
  StatusDot,
} from './components/AppIcons';
import { BrandMark } from './components/BrandLogo';
import { ServiceNotificationModal } from './components/ServiceNotificationModal';
import {
  AppNotificationProvider,
  useAppNotify,
} from './components/ui/AppNotificationProvider';
import { AppPopup } from './components/ui/AppPopup';
import {
  TermsOfServiceView,
  loadTosAcceptance,
  saveTosAcceptance,
  TOS_VERSION,
  TosAcceptanceRecord,
} from './components/TermsOfServiceView';
import {
  AboutSection,
  DeveloperAboutPanel,
} from './components/DeveloperAboutPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { WebApkUpdatePopup } from './components/WebApkUpdatePopup';
import { AndroidApkReleaseModal } from './components/AndroidApkReleaseModal';
import { ApkOAuthBridgeScreen } from './components/ApkOAuthBridgeScreen';
import { PaymentQrPanel } from './components/PaymentQrPanel';
import { QrInputPanel } from './components/QrInputPanel';
import { ReceiptPreview } from './components/ReceiptPreview';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useWebApkUpdater } from './utils/webApkUpdater';
import {
  BackupRecord,
  BackupSettings,
  BackupTriggerType,
  appendActivityLog,
  createBackupSnapshot,
  getSessionBackupPassword,
  listStoredImages,
  loadBackupSettings,
  saveBackupSettings,
} from './utils/backupManager';
import { getInMemoryDriveAccessToken } from './utils/googleDriveAuth';
import {
  DriveApiError,
  uploadBackupToDrive,
} from './utils/googleDriveBackup';
import {
  DEFAULT_DRIVER_PROFILE,
  DriverProfile,
  PaperWidth,
  PassengerEntry,
  ReceiptData,
  SAMPLE_XANH_SM_JSON,
  createEmptyReceipt,
  parseXanhSMJson,
} from './types/receipt';
import {
  cleanPassengerName,
  createPassengerEntry,
  loadPassengerDirectory,
  mergePassengerDirectories,
  normalizePassengerKey,
  savePassengerDirectory,
} from './utils/passengerDirectory';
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

function AppContent() {
  const notify = useAppNotify();
  const isOnline = useOnlineStatus();
  const webApkUpdater = useWebApkUpdater();
  const [profile, setProfile] = useState<DriverProfile>(() => loadProfile());
  const [paymentProfile, setPaymentProfile] = useState<PaymentQrProfile>(() =>
    loadPaymentProfile()
  );
  const [history, setHistory] = useState<ReceiptData[]>(() => loadHistory());
  const [passengers, setPassengers] = useState<PassengerEntry[]>(() =>
    loadPassengerDirectory()
  );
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
  const [tabHistory, setTabHistory] = useState<ActiveTab[]>([]);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;
  const tabHistoryRef = useRef<ActiveTab[]>(tabHistory);
  tabHistoryRef.current = tabHistory;
  const scrollPositionsRef = useRef<Partial<Record<ActiveTab, number>>>({});
  const [aboutSection, setAboutSection] = useState<AboutSection>('overview');
  const [isBluetoothPrinting, setIsBluetoothPrinting] = useState(false);
  const [sharingChannel, setSharingChannel] =
    useState<ShareTargetChannel | null>(null);
  const [showConnTip, setShowConnTip] = useState(false);

  const [tosAcceptance, setTosAcceptance] = useState<TosAcceptanceRecord | null>(() => loadTosAcceptance());
  const [showServiceModal, setShowServiceModal] = useState<boolean>(() => {
    const rec = loadTosAcceptance();
    return !rec || rec.version !== TOS_VERSION;
  });
  const [showFullTermsModal, setShowFullTermsModal] = useState<boolean>(false);

  const handleAgreeTerms = () => {
    const record = saveTosAcceptance();
    setTosAcceptance(record);
    setShowServiceModal(false);
    setShowFullTermsModal(false);
    notify.success('Đã xác nhận Điều khoản dịch vụ E-SMART POS.', {
      title: 'Thành công!',
      icon: <IconShield className="w-5 h-5" />,
      iconTone: 'brand',
      dedupeKey: 'tos-agreed',
    });
  };

  const handleOpenTermsFromModal = () => {
    setShowServiceModal(false);
    setShowFullTermsModal(true);
  };

  const [backupSettings, setBackupSettings] = useState<BackupSettings>(() =>
    loadBackupSettings()
  );
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupVersionTick, setBackupVersionTick] = useState(0);

  const isBackingUpRef = useRef(false);
  const hasMountedDataRef = useRef(false);
  const skipNextAutoChangeRef = useRef(false);
  const passwordWarnedRef = useRef(false);
  const latestStateRef = useRef({
    history,
    passengers,
    profile,
    paymentProfile,
    paperWidth,
    backupSettings,
  });

  latestStateRef.current = {
    history,
    passengers,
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
    savePassengerDirectory(passengers);
  }, [passengers]);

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
          void notify.error(msg, {
            title: 'Sao lưu tự động tạm dừng',
            dedupeKey: 'auto-backup-password-missing',
          });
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
          passengerDirectory: snapshot.passengers,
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

        // Optional Cloud Sync to Google Drive (when Drive auto-backup is active)
        let driveSyncedMessage = '';
        if (snapshot.backupSettings.googleDriveAutoBackup) {
          const driveToken = getInMemoryDriveAccessToken();
          if (!driveToken) {
            setBackupSettings((prev) => ({
              ...prev,
              lastDriveStatus: 'needs_reauth',
              lastDriveError:
                'Phiên Google Drive cần xác thực lại để đồng bộ tự động.',
            }));
          } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setBackupSettings((prev) => ({
              ...prev,
              lastDriveStatus: 'error',
              lastDriveError:
                'Ngoại tuyến: đã lưu bản sao lưu cục bộ, chờ mạng để đồng bộ Drive.',
            }));
          } else {
            setBackupSettings((prev) => ({
              ...prev,
              lastDriveStatus: 'running',
              lastDriveError: null,
            }));
            try {
              const storedImages = await listStoredImages();
              const driveRes = await uploadBackupToDrive({
                token: driveToken,
                record: result.record,
                images: storedImages,
                knownFolderId: snapshot.backupSettings.driveFolderId,
                retentionCount: snapshot.backupSettings.retentionCount,
              });
              setBackupSettings((prev) => ({
                ...prev,
                driveFolderId: driveRes.folderId,
                lastDriveBackupAt: driveRes.uploadedFile.createdTime || result.record.createdAt,
                lastDriveBackupFileName: driveRes.uploadedFile.name,
                lastDriveStatus: 'success',
                lastDriveError: null,
              }));
              setBackupVersionTick((v) => v + 1);
              driveSyncedMessage = ' & Google Drive';
            } catch (driveErr) {
              const isUnauthorized =
                driveErr instanceof DriveApiError &&
                driveErr.errorCode === 'UNAUTHORIZED';
              const driveErrMsg =
                driveErr instanceof Error
                  ? driveErr.message
                  : 'Không thể đồng bộ bản sao lưu lên Google Drive.';
              setBackupSettings((prev) => ({
                ...prev,
                lastDriveStatus: isUnauthorized ? 'needs_reauth' : 'error',
                lastDriveError: driveErrMsg,
              }));
            }
          }
        }

        if (trigger === 'scheduled' || trigger === 'overdue_resume') {
          notify.success(
            `Đã tự động sao lưu ${result.record.receiptCount} biên lai (${result.record.fileName})${driveSyncedMessage}.`,
            {
              title: 'Đồng bộ sao lưu thành công',
              icon: <IconCloudCheck className="w-5 h-5" />,
              iconTone: 'emerald',
              dedupeKey: 'auto-backup-success',
            }
          );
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
        if (trigger === 'manual') {
          throw err;
        }
        void notify.error(`Sao lưu thất bại: ${msg}`, {
          title: 'Lỗi sao lưu tự động',
          dedupeKey: 'auto-backup-error',
        });
        return null;
      } finally {
        isBackingUpRef.current = false;
        setIsBackingUp(false);
      }
    },
    [notify]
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
  }, [history, passengers, profile, paymentProfile, paperWidth, runBackup]);

  const saveToHistory = (item: ReceiptData) => {
    setHistory((prev) => {
      const existing = prev.find((x) => x.id === item.id);
      const mergedItem =
        existing && !item.passengerName && !item.passengerId
          ? {
              ...item,
              passengerId: existing.passengerId,
              passengerName: existing.passengerName,
            }
          : item;
      const deduped = prev.filter((x) => x.id !== item.id);
      return [mergedItem, ...deduped].slice(0, 200);
    });
  };

  const handleAddPassenger = useCallback(
    (name: string, note?: string): PassengerEntry => {
      const cleaned = cleanPassengerName(name);
      const key = normalizePassengerKey(cleaned);
      const existing = latestStateRef.current.passengers.find(
        (p) => normalizePassengerKey(p.name) === key
      );
      if (existing) return existing;

      const created = createPassengerEntry(cleaned, note);
      setPassengers((prev) => {
        if (prev.some((p) => normalizePassengerKey(p.name) === key)) {
          return prev;
        }
        return [created, ...prev];
      });
      appendActivityLog(
        'passenger_updated',
        `Thêm người đi mới vào danh bạ (${created.name})`
      );
      return created;
    },
    []
  );

  const handleUpdatePassenger = useCallback(
    (id: string, name: string, note?: string) => {
      const cleaned = cleanPassengerName(name);
      const cleanedNote = note?.trim() ? note.trim().slice(0, 120) : undefined;
      const prevEntry = latestStateRef.current.passengers.find((p) => p.id === id);
      const prevKey = prevEntry ? normalizePassengerKey(prevEntry.name) : '';

      setPassengers((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                name: cleaned,
                note: cleanedNote,
                updatedAt: new Date().toISOString(),
              }
            : p
        )
      );

      setHistory((prev) =>
        prev.map((item) => {
          const matchedById = item.passengerId === id;
          const matchedByLegacyName =
            !item.passengerId &&
            prevKey &&
            item.passengerName &&
            normalizePassengerKey(item.passengerName) === prevKey;
          if (!matchedById && !matchedByLegacyName) return item;
          return {
            ...item,
            passengerId: id,
            passengerName: cleaned,
          };
        })
      );

      setReceipt((prev) => {
        const matchedById = prev.passengerId === id;
        const matchedByLegacyName =
          !prev.passengerId &&
          prevKey &&
          prev.passengerName &&
          normalizePassengerKey(prev.passengerName) === prevKey;
        if (!matchedById && !matchedByLegacyName) return prev;
        return {
          ...prev,
          passengerId: id,
          passengerName: cleaned,
        };
      });

      appendActivityLog(
        'passenger_updated',
        `Cập nhật người đi (${cleaned})`
      );
    },
    []
  );

  const handleDeletePassenger = useCallback((id: string) => {
    const target = latestStateRef.current.passengers.find((p) => p.id === id);
    setPassengers((prev) => prev.filter((p) => p.id !== id));
    setHistory((prev) =>
      prev.map((item) =>
        item.passengerId === id
          ? {
              ...item,
              passengerId: undefined,
            }
          : item
      )
    );
    if (target) {
      appendActivityLog(
        'passenger_updated',
        `Xóa "${target.name}" khỏi danh bạ (giữ nguyên hóa đơn)`
      );
    }
  }, []);

  const handleAssignReceiptPassenger = useCallback(
    (receiptId: string, passenger: { id?: string; name?: string } | null) => {
      const cleanedName = passenger?.name
        ? cleanPassengerName(passenger.name)
        : undefined;
      setHistory((prev) =>
        prev.map((item) =>
          item.id === receiptId
            ? {
                ...item,
                passengerId: cleanedName ? passenger?.id : undefined,
                passengerName: cleanedName,
              }
            : item
        )
      );
      setReceipt((prev) =>
        prev.id === receiptId
          ? {
              ...prev,
              passengerId: cleanedName ? passenger?.id : undefined,
              passengerName: cleanedName,
            }
          : prev
      );
    },
    []
  );

  const navigateToTab = useCallback((nextTab: ActiveTab) => {
    const currentTab = activeTabRef.current;
    if (currentTab === nextTab) return;
    if (typeof window !== 'undefined') {
      scrollPositionsRef.current[currentTab] = window.scrollY;
    }
    setTabHistory((prev) => [...prev.slice(-19), currentTab]);
    setActiveTab(nextTab);
    if (nextTab === 'preview' && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleBackFromPreview = useCallback(() => {
    const stack = [...tabHistoryRef.current];
    let target: ActiveTab = 'create';
    while (stack.length > 0) {
      const candidate = stack.pop();
      if (candidate && candidate !== 'preview') {
        target = candidate;
        break;
      }
    }
    setTabHistory(stack);
    setActiveTab(target);
    if (typeof window !== 'undefined') {
      const savedY = scrollPositionsRef.current[target] ?? 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      });
    }
  }, []);

  const handleApplyReceipt = (next: ReceiptData, switchToPreview = false) => {
    setReceipt(next);
    saveToHistory(next);
    appendActivityLog(
      'receipt_created',
      `Tạo/cập nhật biên lai ${next.order_id || next.id} (${next.total_pay_display})`
    );
    if (switchToPreview) {
      navigateToTab('preview');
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
    passengerDirectory?: PassengerEntry[];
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

    if (
      Array.isArray(payload.passengerDirectory) &&
      payload.passengerDirectory.length > 0
    ) {
      setPassengers((prev) =>
        mergePassengerDirectories(payload.passengerDirectory || [], prev)
      );
    }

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
    setBackupVersionTick((v) => v + 1);
  };

  const handleSystemPrint = () => {
    saveToHistory(receipt);
    appendActivityLog(
      'receipt_printed',
      `In biên lai ${receipt.order_id || receipt.id} (${paperWidth})`
    );
    window.print();
  };

  const handleRawBTDirect = async () => {
    try {
      saveToHistory(receipt);
      appendActivityLog(
        'receipt_printed',
        `Gửi lệnh in RawBT biên lai ${receipt.order_id || receipt.id}`
      );
      await launchRawBTIntent(receipt, profile, paperWidth, paymentProfile);
      notify.success(
        'Đã gửi lệnh ESC/POS sang ứng dụng RawBT. Nếu máy chưa cài RawBT, vui lòng dùng nút "In hóa đơn" hoặc cài RawBT từ CH Play.',
        {
          title: 'Đã gửi lệnh in RawBT',
          icon: <IconQuickPrint className="w-5 h-5" />,
          iconTone: 'brand',
          dedupeKey: 'print-rawbt',
        }
      );
    } catch (err) {
      void notify.error(
        err instanceof Error ? err.message : 'Không thể gửi lệnh sang RawBT.',
        { title: 'Lỗi in RawBT', dedupeKey: 'print-rawbt-error' }
      );
    }
  };

  const handleBluetoothPrint = async () => {
    setIsBluetoothPrinting(true);
    try {
      saveToHistory(receipt);
      await printViaWebBluetooth(receipt, profile, paperWidth, paymentProfile);
      appendActivityLog(
        'receipt_printed',
        `In Bluetooth biên lai ${receipt.order_id || receipt.id}`
      );
      notify.success('Đã gửi dữ liệu in tới máy in nhiệt Bluetooth.', {
        title: 'In Bluetooth thành công!',
        icon: <IconBluetooth className="w-5 h-5" />,
        iconTone: 'blue',
        dedupeKey: 'print-bluetooth',
      });
    } catch (err) {
      void notify.error(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối máy in Bluetooth.',
        { title: 'Lỗi kết nối Bluetooth', dedupeKey: 'print-bluetooth-error' }
      );
    } finally {
      setIsBluetoothPrinting(false);
    }
  };

  const handleDownloadPng = async () => {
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
      notify.success(res.message, {
        title: 'Đã lưu ảnh hóa đơn',
        icon: <IconDownload className="w-5 h-5" />,
        iconTone: 'emerald',
        dedupeKey: 'download-png',
      });
    } catch (err) {
      void notify.error(
        err instanceof Error
          ? err.message
          : 'Không thể lưu ảnh hóa đơn vào bộ nhớ máy.',
        { title: 'Không thể lưu ảnh', dedupeKey: 'download-png-error' }
      );
    }
  };

  const handleShareReceipt = async (channel: ShareTargetChannel) => {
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
        notify.success(result.message, {
          title: 'Chia sẻ thành công!',
          icon: <IconShare className="w-5 h-5" />,
          iconTone: 'sky',
          dedupeKey: `share-receipt-${channel}`,
        });
      }
    } catch (err) {
      void notify.error(
        err instanceof Error
          ? err.message
          : 'Không thể chia sẻ hình ảnh hóa đơn.',
        { title: 'Không thể chia sẻ hóa đơn', dedupeKey: 'share-receipt-error' }
      );
    } finally {
      setSharingChannel(null);
    }
  };

  const renderPrinterPanel = () => (
    <div className="space-y-4">
      {/* Paper Width Selector & Title */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleBackFromPreview}
              aria-label="Quay lại trang trước"
              title="Quay lại"
              className={`${
                activeTab === 'preview' ? 'inline-flex' : 'inline-flex md:hidden'
              } w-10 h-10 rounded-full bg-slate-100/95 hover:bg-slate-200/85 active:scale-[0.94] border border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] items-center justify-center text-slate-800 transition-all shrink-0 print:hidden`}
            >
              <IconChevronLeft className="w-[18px] h-[18px]" strokeWidth={2.15} />
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                Xem trước hóa đơn
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {paperWidth === '58mm' ? 'Khổ K57 (58mm)' : 'Khổ K80 (80mm)'}
              </p>
            </div>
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
            <div className="text-xs font-semibold text-slate-800 truncate">
              QR thanh toán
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
              Ẩn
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
              Hiện
            </button>
          </div>
        </div>

        {/* Primary & Secondary Print Controls */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleSystemPrint}
            title="In hóa đơn qua RawBT hoặc hệ thống"
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] active:scale-[0.99] text-white text-sm font-semibold transition-all px-4"
          >
            <IconPrinter className="w-4 h-4" />
            <span className="truncate">In hóa đơn</span>
          </button>

          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleRawBTDirect}
              title="Gửi lệnh ESC/POS thẳng sang RawBT"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-[11px] sm:text-xs font-medium transition-colors px-1.5 sm:px-2.5"
            >
              <IconQuickPrint className="w-3.5 h-3.5 text-[#008080]" />
              <span className="truncate">RawBT</span>
            </button>

            <button
              type="button"
              onClick={handleBluetoothPrint}
              disabled={isBluetoothPrinting}
              title="In qua máy in nhiệt Bluetooth"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-[11px] sm:text-xs font-medium transition-colors px-1.5 sm:px-2.5"
            >
              {isBluetoothPrinting ? (
                <IconLoading className="w-3.5 h-3.5 text-blue-600 animate-spin" />
              ) : (
                <IconBluetooth className="w-3.5 h-3.5 text-blue-600" />
              )}
              <span className="truncate">
                {isBluetoothPrinting ? 'Đang nối' : 'Bluetooth'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              title="Lưu ảnh hóa đơn PNG"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-[11px] sm:text-xs font-medium transition-colors px-1.5 sm:px-2.5"
            >
              <IconDownload className="w-3.5 h-3.5 text-slate-600" />
              <span className="truncate">Lưu PNG</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleShareReceipt('zalo')}
              disabled={sharingChannel !== null}
              title="Chia sẻ hóa đơn qua Zalo"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/60 hover:bg-blue-50 disabled:opacity-60 text-blue-800 text-xs font-semibold transition-colors px-2 sm:px-3"
            >
              {sharingChannel === 'zalo' ? (
                <IconLoading className="w-3.5 h-3.5 text-blue-600 animate-spin" />
              ) : (
                <IconShare className="w-3.5 h-3.5 text-blue-600" />
              )}
              <span className="truncate">
                {sharingChannel === 'zalo' ? 'Đang tạo...' : 'Zalo'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleShareReceipt('mail')}
              disabled={sharingChannel !== null}
              title="Gửi hóa đơn qua email"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold transition-colors px-2 sm:px-3"
            >
              {sharingChannel === 'mail' ? (
                <IconLoading className="w-3.5 h-3.5 text-[#008080] animate-spin" />
              ) : (
                <IconMail className="w-3.5 h-3.5 text-[#008080]" />
              )}
              <span className="truncate">
                {sharingChannel === 'mail' ? 'Đang tạo...' : 'Mail'}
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
      <header className="sticky top-0 z-30 w-full esmart-header-safe bg-white/95 backdrop-blur-md border-b border-slate-200 print:hidden">
        <div className="max-w-6xl mx-auto h-12 md:h-16 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigateToTab('create');
            }}
            className="min-w-0 flex items-center gap-2 font-display text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[#0A4D9E] shrink"
          >
            <BrandMark size={28} decorative />
            <span className="truncate">E-SMART POS</span>
          </a>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium">
            <button
              type="button"
              onClick={() => navigateToTab('create')}
              className={`py-1 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeTab === 'create' || activeTab === 'preview'
                  ? 'border-[#008080] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <IconPrinter
                active={activeTab === 'create' || activeTab === 'preview'}
                className="w-4 h-4"
              />
              <span>In hóa đơn</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('payment')}
              className={`py-1 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeTab === 'payment'
                  ? 'border-[#008080] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <IconQrCode active={activeTab === 'payment'} className="w-4 h-4" />
              <span>VietQR</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('history')}
              className={`py-1 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors tabular-nums ${
                activeTab === 'history'
                  ? 'border-[#008080] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <IconHistory active={activeTab === 'history'} className="w-4 h-4" />
              <span>Lịch sử ({history.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                navigateToTab('about');
                setAboutSection('overview');
              }}
              className={`py-1 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeTab === 'about'
                  ? 'border-[#008080] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <IconInfo active={activeTab === 'about'} className="w-4 h-4" />
              <span>Thông tin</span>
            </button>
          </nav>

          {/* Zone 3: Live Connection Status Icon + Primary Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() => setShowServiceModal(true)}
              title="Thông báo dịch vụ & Điều khoản"
              aria-label="Thông báo dịch vụ & Điều khoản"
              className="px-2.5 h-9 rounded-xl border border-[#0A4D9E]/30 bg-[#0A4D9E]/10 hover:bg-[#0A4D9E]/20 text-[#0A4D9E] dark:text-[#38BDF8] text-[12px] font-semibold flex items-center gap-1.5 transition-colors shrink-0"
            >
              <IconShield className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Điều khoản</span>
            </button>

            <button
              type="button"
              onClick={() => setShowConnTip((prev) => !prev)}
              onBlur={() => window.setTimeout(() => setShowConnTip(false), 180)}
              title={isOnline ? 'Đang hoạt động' : 'Ngoại tuyến'}
              aria-label={isOnline ? 'Trạng thái: Đang hoạt động' : 'Trạng thái: Ngoại tuyến'}
              className="w-9 h-9 rounded-xl border border-black/[0.06] bg-white/70 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] hover:bg-slate-100/80 flex items-center justify-center relative shrink-0 transition-colors"
            >
              {isOnline ? (
                <IconOnline className="w-4 h-4 text-[#1E8E3E]" />
              ) : (
                <IconOffline className="w-4 h-4 text-[#8E8E93]" />
              )}
              <StatusDot
                state={isOnline ? 'online' : 'offline'}
                className="absolute top-1.5 right-1.5 ring-2 ring-white"
              />
            </button>
            {showConnTip && (
              <div
                role="status"
                className="absolute right-0 top-11 z-50 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-lg"
              >
                {isOnline ? 'Đang hoạt động' : 'Ngoại tuyến'}
              </div>
            )}
            <PWAInstallButton
              onOpenInstallTab={() => {
                navigateToTab('about');
                setAboutSection('apk');
              }}
            />
          </div>
        </div>
      </header>

      {/* Offline Status Banner */}
      {!isOnline && (
        <div className="bg-slate-100 border-b border-slate-200 esmart-banner-safe py-2 text-xs text-slate-700 flex items-center justify-center gap-2 print:hidden">
          <StatusDot state="offline" />
          <IconOffline className="w-3.5 h-3.5 text-slate-500" />
          <span className="truncate">
            Ngoại tuyến · Vẫn quét QR và in bình thường.
          </span>
        </div>
      )}

      {/* Modern Centered WebAPK / PWA Update Popup Modal */}
      <WebApkUpdatePopup />

      {/* Automatic Android APK GitHub Release Update Modal */}
      <AndroidApkReleaseModal
        onNavigateToSettings={() => {
          setAboutSection('apk');
          navigateToTab('about');
          if (typeof window !== 'undefined') {
            window.requestAnimationFrame(() => {
              window.scrollTo({ top: 0, behavior: 'auto' });
            });
          }
        }}
      />

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto esmart-main-safe pt-3 sm:pt-4 md:pt-8 print:p-0 print:max-w-none">
        {/* Desktop Header Context (Non-sticky) */}
        <div className="hidden md:flex items-end justify-between mb-6 print:hidden">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              E-SMART POS · In hóa đơn
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Khổ K57/K80 · RawBT, Bluetooth &amp; AI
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
                passengers={passengers}
                onSelectReceipt={(item) => {
                  setReceipt(item);
                  navigateToTab('create');
                }}
                onShareReceipt={(item, channel) =>
                  shareReceiptImage(
                    channel,
                    item,
                    profile,
                    paperWidth,
                    paymentProfile
                  )
                }
                onDeleteReceipt={(id) =>
                  setHistory((prev) => prev.filter((item) => item.id !== id))
                }
                onClearHistory={() => setHistory([])}
                onNavigateCreate={() => navigateToTab('create')}
                onAddPassenger={handleAddPassenger}
                onUpdatePassenger={handleUpdatePassenger}
                onDeletePassenger={handleDeletePassenger}
                onAssignReceiptPassenger={handleAssignReceiptPassenger}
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

          <div className="md:col-span-5 md:sticky md:top-[calc(5.25rem+var(--safe-top))]">
            {renderPrinterPanel()}
          </div>
        </div>

        {/* Mobile Single-Column Ergonomic Thumb Layout */}
        <div className="md:hidden">
          <div
            className={
              activeTab === 'create'
                ? 'rounded-2xl border border-slate-200 bg-white p-4'
                : 'hidden'
            }
          >
            <QrInputPanel
              receipt={receipt}
              profile={profile}
              onApplyReceipt={handleApplyReceipt}
              onUpdateField={handleUpdateField}
            />
          </div>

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

          <div className={activeTab === 'history' ? 'block' : 'hidden'}>
            <HistoryPanel
              history={history}
              passengers={passengers}
              onSelectReceipt={(item) => {
                setReceipt(item);
                navigateToTab('preview');
              }}
              onShareReceipt={(item, channel) =>
                shareReceiptImage(
                  channel,
                  item,
                  profile,
                  paperWidth,
                  paymentProfile
                )
              }
              onDeleteReceipt={(id) =>
                setHistory((prev) => prev.filter((item) => item.id !== id))
              }
              onClearHistory={() => setHistory([])}
              onNavigateCreate={() => navigateToTab('create')}
              onAddPassenger={handleAddPassenger}
              onUpdatePassenger={handleUpdatePassenger}
              onDeletePassenger={handleDeletePassenger}
              onAssignReceiptPassenger={handleAssignReceiptPassenger}
            />
          </div>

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

      {/* Mobile Bottom Tab Bar (iOS minimalist icon + short label) */}
      <nav
        aria-label="Điều hướng"
        className="esmart-bottom-nav-safe md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center print:hidden"
      >
        <button
          type="button"
          onClick={() => navigateToTab('create')}
          aria-label="Tạo mới"
          title="Tạo mới"
          className={`h-[58px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'create' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <IconQrCode active={activeTab === 'create'} className="w-5 h-5" />
          <span className="text-[10px] sm:text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            Tạo
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateToTab('preview')}
          aria-label="In hóa đơn"
          title="In hóa đơn"
          className={`h-[58px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'preview' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <IconReceipt active={activeTab === 'preview'} className="w-5 h-5" />
          <span className="text-[10px] sm:text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            In HĐ
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateToTab('payment')}
          aria-label="VietQR"
          title="VietQR"
          className={`h-[58px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'payment' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <IconWallet active={activeTab === 'payment'} className="w-5 h-5" />
          <span className="text-[10px] sm:text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            VietQR
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateToTab('history')}
          aria-label="Lịch sử"
          title="Lịch sử"
          className={`h-[58px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'history' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <IconHistory active={activeTab === 'history'} className="w-5 h-5" />
          <span className="text-[10px] sm:text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            Lịch sử
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateToTab('about')}
          aria-label="Thông tin"
          title="Thông tin"
          className={`h-[58px] min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            activeTab === 'about' ? 'text-[#008080]' : 'text-slate-500'
          }`}
        >
          <IconInfo active={activeTab === 'about'} className="w-5 h-5" />
          <span className="text-[10px] sm:text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
            Thông tin
          </span>
        </button>
      </nav>

      {/* Service Notification Modal (Startup / First Launch) */}
      <ServiceNotificationModal
        isOpen={showServiceModal}
        isMandatory={!tosAcceptance || tosAcceptance.version !== TOS_VERSION}
        onClose={() => setShowServiceModal(false)}
        onOpenTerms={handleOpenTermsFromModal}
        onAgree={handleAgreeTerms}
      />

      {/* Full Terms of Service Modal (Centered Flat Apple iOS Popup) */}
      <AppPopup
        isOpen={showFullTermsModal}
        onClose={() => {
          setShowFullTermsModal(false);
          if (!tosAcceptance || tosAcceptance.version !== TOS_VERSION) {
            setShowServiceModal(true);
          }
        }}
        variant="center"
        surface="flat"
        size="2xl"
        zIndexClass="z-50"
        title="Điều khoản dịch vụ E-SMART POS"
        subtitle={`Phiên bản ${TOS_VERSION}`}
        icon={<IconShield className="w-4 h-4" />}
        iconTone="blue"
        scrollableBody={false}
      >
        <TermsOfServiceView
          developerName="Phạm Văn Thông"
          acceptance={tosAcceptance}
          onConfirmAccept={handleAgreeTerms}
        />
      </AppPopup>
    </div>
  );
}

export default function App() {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('esmart_apk_oauth') === '1') {
      return <ApkOAuthBridgeScreen nonce={params.get('nonce') || ''} />;
    }
  }

  return (
    <AppNotificationProvider>
      <AppContent />
    </AppNotificationProvider>
  );
}
