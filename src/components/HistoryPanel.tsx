import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconCalendar,
  IconCar,
  IconCheck,
  IconClock,
  IconClose,
  IconCopy,
  IconDelete,
  IconDollar,
  IconEdit,
  IconFileText,
  IconFlag,
  IconGift,
  IconHistory,
  IconInfo,
  IconLoading,
  IconLocation,
  IconMail,
  IconMap,
  IconMessage,
  IconPhone,
  IconPrinter,
  IconReceipt,
  IconSale,
  IconSearch,
  IconShare,
  IconSuccess,
  IconUser,
  IconUserCheck,
  IconUserPlus,
  IconUsers,
  IconWarning,
} from './AppIcons';
import { PassengerEntry, ReceiptData } from '../types/receipt';
import { parseVndAmount } from '../utils/vietqr';
import {
  BarChartPeriod,
  filterByBarChartPeriod,
  getDefaultCustomDates,
  parseDistanceKm,
} from '../utils/analyticsEngine';
import {
  cleanPassengerName,
  normalizePassengerKey,
  receiptMatchesPassenger,
  validatePassengerName,
} from '../utils/passengerDirectory';
import {
  classifyReceiptPromotion,
  classifySummaryPromotion,
  formatVndCompact,
  getReceiptValidityStatus,
  resolveReceiptPassengerDisplay,
  splitReceiptDateTime,
} from '../utils/historyReceiptDisplay';
import type { ShareTargetChannel } from '../utils/thermalPrinter';
import { AssignPassengerModal } from './AssignPassengerModal';
import { PassengerDirectoryModal } from './PassengerDirectoryModal';
import { DaySummary, RevenueChart } from './RevenueChart';
import { AppConfirmPopup, AppPopup } from './ui/AppPopup';

interface HistoryPanelProps {
  history: ReceiptData[];
  passengers: PassengerEntry[];
  onSelectReceipt: (item: ReceiptData) => void;
  onShareReceipt?: (
    item: ReceiptData,
    channel: ShareTargetChannel
  ) => Promise<{ cancelled?: boolean; message: string }>;
  onDeleteReceipt: (id: string) => void;
  onClearHistory: () => void;
  onNavigateCreate?: () => void;
  onAddPassenger: (name: string, note?: string) => PassengerEntry;
  onUpdatePassenger: (id: string, name: string, note?: string) => void;
  onDeletePassenger: (id: string) => void;
  onAssignReceiptPassenger: (
    receiptId: string,
    passenger: { id?: string; name?: string } | null
  ) => void;
}

const WEEKDAYS_VI = [
  'Chủ nhật',
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy',
];

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toDateDisplay(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

function parseReceiptDate(item: ReceiptData): Date | null {
  const printed = (item.printed_at || '').trim();
  const dmyMatch = printed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const parsed = new Date(year, month - 1, day);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
  }

  const ymdMatch = printed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const parsed = new Date(year, month - 1, day);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
  }

  if (item.created_at_iso) {
    const iso = new Date(item.created_at_iso);
    if (!Number.isNaN(iso.getTime())) {
      return new Date(iso.getFullYear(), iso.getMonth(), iso.getDate());
    }
  }

  return null;
}

function formatDayTitle(date: Date | null, dateDisplay: string): string {
  if (!date) return 'Không rõ ngày';
  const now = new Date();
  const todayKey = toDayKey(now);
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1
  );
  const yesterdayKey = toDayKey(yesterday);
  const targetKey = toDayKey(date);

  if (targetKey === todayKey) return `Hôm nay · ${dateDisplay}`;
  if (targetKey === yesterdayKey) return `Hôm qua · ${dateDisplay}`;
  return `${WEEKDAYS_VI[date.getDay()]} · ${dateDisplay}`;
}

function buildReceiptShareText(item: ReceiptData): string {
  const promo = classifyReceiptPromotion(item);
  const { rawDisplay } = splitReceiptDateTime(item);
  const lines = [
    item.order_id && item.order_id !== '---'
      ? `Hoá đơn E-SMART POS #${item.order_id}`
      : 'Hoá đơn E-SMART POS',
    `Thời gian: ${rawDisplay}`,
    `Điểm đón: ${item.pickup || '---'}`,
    `Điểm đến: ${item.dropoff || '---'}`,
    `Quãng đường: ${item.distance_display || '0km'}`,
    ...(promo.kind !== 'none'
      ? [
          `Ưu đãi (${promo.label}): ${
            promo.discountAmount > 0
              ? `-${formatVndCompact(promo.discountAmount)}`
              : item.discount_display || '0đ'
          }`,
        ]
      : []),
    `Tổng tiền: ${item.total_pay_display || '0đ'}`,
  ];
  return lines.join('\n');
}

const PromoInlineIcon: React.FC<{
  kind: 'free' | 'sale' | 'none';
  discountAmount?: number;
  showAmount?: boolean;
  size?: 'sm' | 'md';
}> = ({ kind, discountAmount = 0, showAmount = false, size = 'sm' }) => {
  if (kind === 'none') return null;

  const iconClass = size === 'md' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0';

  if (kind === 'free') {
    const tipText =
      discountAmount > 0
        ? `Ưu đãi miễn phí (0đ · -${formatVndCompact(discountAmount)})`
        : 'Ưu đãi miễn phí (0đ)';
    return (
      <span
        className="inline-flex items-center gap-1 text-xs font-medium leading-none shrink-0 whitespace-nowrap text-emerald-600 dark:text-emerald-400"
        title={tipText}
        aria-label={tipText}
      >
        <IconGift className={iconClass} />
        {showAmount && discountAmount > 0 && (
          <span className="tabular-nums">-{formatVndCompact(discountAmount)}</span>
        )}
      </span>
    );
  }

  const tipText =
    discountAmount > 0
      ? `Giảm giá (-${formatVndCompact(discountAmount)})`
      : 'Giảm giá';

  return (
    <span
      className="inline-flex items-center gap-1 text-xs font-semibold leading-none shrink-0 whitespace-nowrap text-orange-600 dark:text-orange-400"
      title={tipText}
      aria-label={tipText}
    >
      <IconSale className={iconClass} />
      {showAmount && discountAmount > 0 && (
        <span className="tabular-nums">-{formatVndCompact(discountAmount)}</span>
      )}
    </span>
  );
};

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  history,
  passengers,
  onSelectReceipt,
  onShareReceipt,
  onDeleteReceipt,
  onClearHistory,
  onAddPassenger,
  onUpdatePassenger,
  onDeletePassenger,
  onAssignReceiptPassenger,
}) => {
  const defaultCustomDates = useMemo(() => getDefaultCustomDates(), []);
  const [query, setQuery] = useState('');
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [barPeriod, setBarPeriod] = useState<BarChartPeriod>('all');
  const [barCustomStart, setBarCustomStart] = useState<string>(
    defaultCustomDates.start
  );
  const [barCustomEnd, setBarCustomEnd] = useState<string>(
    defaultCustomDates.end
  );
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [directoryPickReceiptId, setDirectoryPickReceiptId] = useState<
    string | null
  >(null);
  const [quickAssignReceiptId, setQuickAssignReceiptId] = useState<
    string | null
  >(null);

  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [expandedPassengerIds, setExpandedPassengerIds] = useState<Set<string>>(
    () => new Set()
  );
  const [passengerDraft, setPassengerDraft] = useState('');
  const [passengerError, setPassengerError] = useState<string | null>(null);

  const togglePassengerExpanded = (receiptId: string) => {
    if (editingReceiptId === receiptId) {
      setEditingReceiptId(null);
      setPassengerDraft('');
      setPassengerError(null);
    }
    setExpandedPassengerIds((prev) => {
      const next = new Set(prev);
      if (next.has(receiptId)) {
        next.delete(receiptId);
      } else {
        next.add(receiptId);
      }
      return next;
    });
  };

  const [activePassengerFilter, setActivePassengerFilter] = useState<{
    id?: string;
    name: string;
  } | null>(null);

  const [detailReceipt, setDetailReceipt] = useState<ReceiptData | null>(null);
  const [shareReceipt, setShareReceipt] = useState<ReceiptData | null>(null);
  const [sharingAction, setSharingAction] = useState<
    'zalo' | 'mail' | 'copy' | null
  >(null);
  const [actionToast, setActionToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [pendingDeleteReceipt, setPendingDeleteReceipt] =
    useState<ReceiptData | null>(null);
  const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);

  const [iconTooltip, setIconTooltip] = useState<string | null>(null);
  const tooltipTimerRef = useRef<number | null>(null);

  const showIconTip = (label: string) => {
    setIconTooltip(label);
    if (tooltipTimerRef.current !== null) {
      window.clearTimeout(tooltipTimerRef.current);
    }
    tooltipTimerRef.current = window.setTimeout(() => {
      setIconTooltip(null);
      tooltipTimerRef.current = null;
    }, 2200);
  };

  useEffect(() => {
    return () => {
      if (tooltipTimerRef.current !== null) {
        window.clearTimeout(tooltipTimerRef.current);
      }
    };
  }, []);

  const showToast = (type: 'success' | 'error', message: string) => {
    setActionToast({ type, message });
  };

  const syncedPassengerFilter = useMemo(() => {
    if (!activePassengerFilter) return null;
    if (activePassengerFilter.id) {
      const latest = passengers.find((p) => p.id === activePassengerFilter.id);
      if (latest) return { id: latest.id, name: latest.name };
    }
    return activePassengerFilter;
  }, [activePassengerFilter, passengers]);

  const directoryPickTarget = useMemo(
    () =>
      directoryPickReceiptId
        ? history.find((item) => item.id === directoryPickReceiptId) || null
        : null,
    [directoryPickReceiptId, history]
  );

  const quickAssignTarget = useMemo(
    () =>
      quickAssignReceiptId
        ? history.find((item) => item.id === quickAssignReceiptId) || null
        : null,
    [quickAssignReceiptId, history]
  );

  const openDirectoryForFilter = () => {
    setDirectoryPickReceiptId(null);
    setDirectoryOpen(true);
  };

  const openDirectoryForReceipt = (receiptId: string) => {
    setEditingReceiptId(null);
    setPassengerError(null);
    setDirectoryPickReceiptId(receiptId);
    setDirectoryOpen(true);
  };

  const openQuickAssignPassenger = (receiptId: string) => {
    setEditingReceiptId(null);
    setPassengerError(null);
    setQuickAssignReceiptId(receiptId);
  };

  const startInlinePassengerEdit = (item: ReceiptData) => {
    setEditingReceiptId(item.id);
    setPassengerDraft(item.passengerName || '');
    setPassengerError(null);
  };

  const cancelInlinePassengerEdit = () => {
    setEditingReceiptId(null);
    setPassengerDraft('');
    setPassengerError(null);
  };

  const saveInlinePassenger = (receiptId: string, rawInput: string) => {
    const cleaned = cleanPassengerName(rawInput);
    if (!cleaned) {
      onAssignReceiptPassenger(receiptId, null);
      cancelInlinePassengerEdit();
      return;
    }

    const check = validatePassengerName(cleaned);
    if (!check.ok) {
      setPassengerError(check.error);
      return;
    }

    const existing = passengers.find(
      (p) =>
        normalizePassengerKey(p.name) === normalizePassengerKey(check.cleaned)
    );
    if (existing) {
      onAssignReceiptPassenger(receiptId, {
        id: existing.id,
        name: existing.name,
      });
    } else {
      const created = onAddPassenger(check.cleaned);
      onAssignReceiptPassenger(receiptId, {
        id: created.id,
        name: created.name,
      });
    }
    cancelInlinePassengerEdit();
  };

  const handleShareViaChannel = async (
    item: ReceiptData,
    channel: ShareTargetChannel
  ) => {
    if (sharingAction) return;
    setSharingAction(channel);
    try {
      if (onShareReceipt) {
        const res = await onShareReceipt(item, channel);
        setShareReceipt(null);
        if (!res.cancelled && res.message) {
          showToast('success', res.message);
        }
        return;
      }

      const text = buildReceiptShareText(item);
      const nav = navigator as Navigator & {
        share?: (data?: ShareData) => Promise<void>;
      };
      if (typeof nav.share === 'function') {
        await nav.share({
          title: `Hoá đơn ${item.order_id || ''}`.trim(),
          text,
        });
        setShareReceipt(null);
        showToast('success', 'Thành công · Đã mở chia sẻ hóa đơn.');
        return;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setShareReceipt(null);
        showToast('success', 'Thành công · Đã sao chép nội dung hóa đơn.');
        return;
      }

      throw new Error('Thiết bị chưa hỗ trợ chia sẻ trực tiếp.');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setShareReceipt(null);
        return;
      }
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Thất bại · Không thể chia sẻ hóa đơn.'
      );
    } finally {
      setSharingAction(null);
    }
  };

  const handleCopySummary = async (item: ReceiptData) => {
    if (sharingAction) return;
    setSharingAction('copy');
    try {
      const text = buildReceiptShareText(item);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setShareReceipt(null);
      showToast('success', 'Thành công · Đã sao chép hóa đơn.');
    } catch {
      showToast('error', 'Thất bại · Không thể sao chép hóa đơn.');
    } finally {
      setSharingAction(null);
    }
  };

  const inlineSuggestions = useMemo(() => {
    if (!editingReceiptId) return [];
    const sorted = [...passengers].sort((a, b) =>
      a.name.localeCompare(b.name, 'vi')
    );
    const key = normalizePassengerKey(passengerDraft);
    const matched = key
      ? sorted.filter((p) => normalizePassengerKey(p.name).includes(key))
      : sorted;
    return matched.slice(0, 5);
  }, [editingReceiptId, passengers, passengerDraft]);

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      if (
        syncedPassengerFilter &&
        !receiptMatchesPassenger(item, syncedPassengerFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (item.order_id || '').toLowerCase().includes(q) ||
        (item.driver_name || '').toLowerCase().includes(q) ||
        (item.passengerName || '').toLowerCase().includes(q) ||
        (item.pickup || '').toLowerCase().includes(q) ||
        (item.dropoff || '').toLowerCase().includes(q) ||
        (item.total_pay_display || '').toLowerCase().includes(q) ||
        (item.printed_at || '').toLowerCase().includes(q)
      );
    });
  }, [history, query, syncedPassengerFilter]);

  const periodScoped = useMemo(
    () =>
      filterByBarChartPeriod(searched, barPeriod, barCustomStart, barCustomEnd),
    [searched, barPeriod, barCustomStart, barCustomEnd]
  );

  const dailyGroups = useMemo<DaySummary[]>(() => {
    const map = new Map<
      string,
      {
        dayKey: string;
        dateDisplay: string;
        dayTitle: string;
        receipts: ReceiptData[];
        totalReceived: number;
        totalDiscount: number;
        totalDistanceKm: number;
      }
    >();
    const seenIds = new Set<string>();

    for (const item of periodScoped.filtered) {
      if (item.id) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
      }

      const parsedDate = parseReceiptDate(item);
      const dayKey = parsedDate ? toDayKey(parsedDate) : '0000-00-00';
      const dateDisplay = parsedDate
        ? toDateDisplay(parsedDate)
        : 'Không rõ ngày';
      const dayTitle = formatDayTitle(parsedDate, dateDisplay);

      const existing = map.get(dayKey);
      const received = parseVndAmount(item.total_pay_display);
      const discount = parseVndAmount(item.discount_display);
      const distanceKm = parseDistanceKm(item.distance_display);

      if (existing) {
        existing.receipts.push(item);
        existing.totalReceived += received;
        existing.totalDiscount += discount;
        existing.totalDistanceKm += distanceKm;
      } else {
        map.set(dayKey, {
          dayKey,
          dateDisplay,
          dayTitle,
          receipts: [item],
          totalReceived: received,
          totalDiscount: discount,
          totalDistanceKm: distanceKm,
        });
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.dayKey.localeCompare(a.dayKey))
      .map((group) => ({
        ...group,
        totalBeforeDiscount: group.totalReceived + group.totalDiscount,
      }));
  }, [periodScoped.filtered]);

  const activeDayKey =
    selectedDayKey && dailyGroups.some((g) => g.dayKey === selectedDayKey)
      ? selectedDayKey
      : null;

  const visibleGroups = useMemo(() => {
    if (!activeDayKey) return dailyGroups;
    return dailyGroups.filter((g) => g.dayKey === activeDayKey);
  }, [dailyGroups, activeDayKey]);

  const periodSummary = useMemo(() => {
    const totals = dailyGroups.reduce(
      (acc, g) => ({
        totalReceived: acc.totalReceived + g.totalReceived,
        totalDiscount: acc.totalDiscount + g.totalDiscount,
        tripCount: acc.tripCount + g.receipts.length,
        totalDistanceKm: acc.totalDistanceKm + g.totalDistanceKm,
      }),
      { totalReceived: 0, totalDiscount: 0, tripCount: 0, totalDistanceKm: 0 }
    );
    return {
      ...totals,
      totalBeforeDiscount: totals.totalReceived + totals.totalDiscount,
    };
  }, [dailyGroups]);

  const summaryScope = useMemo(() => {
    const totals = visibleGroups.reduce(
      (acc, g) => ({
        totalReceived: acc.totalReceived + g.totalReceived,
        totalDiscount: acc.totalDiscount + g.totalDiscount,
        receiptCount: acc.receiptCount + g.receipts.length,
        totalDistanceKm: acc.totalDistanceKm + g.totalDistanceKm,
      }),
      { totalReceived: 0, totalDiscount: 0, receiptCount: 0, totalDistanceKm: 0 }
    );
    return {
      ...totals,
      totalBeforeDiscount: totals.totalReceived + totals.totalDiscount,
    };
  }, [visibleGroups]);

  const activeDayGroup = activeDayKey
    ? dailyGroups.find((g) => g.dayKey === activeDayKey) || null
    : null;

  const scopePromoKind = classifySummaryPromotion(
    summaryScope.totalReceived,
    summaryScope.totalDiscount
  );

  const detailPromo = detailReceipt
    ? classifyReceiptPromotion(detailReceipt)
    : null;
  const detailTime = detailReceipt
    ? splitReceiptDateTime(detailReceipt)
    : null;
  const detailStatus = detailReceipt
    ? getReceiptValidityStatus(detailReceipt)
    : 'success';
  const detailPassengerInfo = useMemo(
    () =>
      detailReceipt
        ? resolveReceiptPassengerDisplay(detailReceipt, passengers)
        : null,
    [detailReceipt, passengers]
  );

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="text-[17px] font-bold text-slate-900 tracking-tight truncate">
            Lịch sử hóa đơn
          </h2>
          <button
            type="button"
            onClick={() =>
              showIconTip(`Tổng ${history.length} hóa đơn lưu trên máy`)
            }
            title="Tổng số hóa đơn lưu trên máy"
            className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-slate-500 tabular-nums truncate"
          >
            <IconCar className="w-3.5 h-3.5 text-[#008080] shrink-0" />
            <span className="font-semibold text-slate-700">
              {history.length}
            </span>
          </button>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={() => setShowClearAllConfirm(true)}
            title="Xóa tất cả"
            aria-label="Xóa tất cả"
            className="min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 bg-white text-red-600 hover:bg-red-50 active:scale-[0.97] transition-all shrink-0 inline-flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          >
            <IconDelete className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Action Status Feedback Banner (Thành công / Thất bại) */}
      {actionToast && (
        <div
          role="status"
          className={`rounded-2xl border px-3 py-2.5 text-xs font-medium flex items-center justify-between gap-2 shadow-sm ${
            actionToast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200/90 text-emerald-900'
              : 'bg-red-50 border-red-200/90 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {actionToast.type === 'success' ? (
              <IconSuccess
                aria-label="Thành công"
                className="w-4 h-4 text-emerald-600 shrink-0"
              />
            ) : (
              <IconWarning
                aria-label="Thất bại"
                className="w-4 h-4 text-red-600 shrink-0"
              />
            )}
            <span className="truncate">{actionToast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionToast(null)}
            aria-label="Đóng thông báo"
            className="min-h-[28px] min-w-[28px] rounded-lg hover:bg-black/5 flex items-center justify-center shrink-0"
          >
            <IconClose className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search Bar & Passenger Directory Filter Strip */}
      {history.length > 0 && (
        <div className="space-y-2">
          <div className="relative">
            <IconSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã, người đi, tài xế, địa chỉ..."
              aria-label="Tìm kiếm biên lai"
              className="w-full min-h-[44px] rounded-2xl border border-slate-200/90 bg-white pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080] shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <IconClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white px-3 py-2 flex items-center justify-between gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <button
              type="button"
              onClick={() =>
                showIconTip(
                  syncedPassengerFilter
                    ? `Đang lọc người đi: ${syncedPassengerFilter.name}`
                    : 'Lọc theo người đi: Tất cả'
                )
              }
              title="Lọc theo người đi"
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  syncedPassengerFilter
                    ? 'bg-[#008080] text-white'
                    : 'bg-teal-50 text-[#007070]'
                }`}
              >
                {syncedPassengerFilter ? (
                  <IconUserCheck className="w-4 h-4" />
                ) : (
                  <IconUser className="w-4 h-4" />
                )}
              </span>
              <span className="text-xs font-semibold text-slate-900 truncate">
                {syncedPassengerFilter
                  ? syncedPassengerFilter.name
                  : 'Tất cả người đi'}
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {syncedPassengerFilter && (
                <button
                  type="button"
                  onClick={() => setActivePassengerFilter(null)}
                  aria-label="Bỏ lọc người đi"
                  title="Bỏ lọc người đi"
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors"
                >
                  <IconClose className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={openDirectoryForFilter}
                aria-label="Mở danh bạ người đi"
                title={`Danh bạ người đi (${passengers.length})`}
                className="min-h-[38px] px-3 rounded-xl bg-teal-50 hover:bg-teal-100/80 text-[#007070] text-xs font-semibold inline-flex items-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap tabular-nums"
              >
                <IconUsers className="w-4 h-4" />
                <span>{passengers.length}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {history.length > 0 &&
        (searched.length > 0 || syncedPassengerFilter !== null) && (
          <>
            <RevenueChart
              dailyGroups={dailyGroups}
              passengers={passengers}
              onSelectDay={(dayKey) =>
                setSelectedDayKey((prev) => (prev === dayKey ? null : dayKey))
              }
              activeDayKey={activeDayKey}
              period={barPeriod}
              onChangePeriod={(nextPeriod) => {
                setBarPeriod(nextPeriod);
                setSelectedDayKey(null);
              }}
              customStart={barCustomStart}
              customEnd={barCustomEnd}
              onChangeCustomStart={(val) => {
                setBarCustomStart(val);
                setSelectedDayKey(null);
              }}
              onChangeCustomEnd={(val) => {
                setBarCustomEnd(val);
                setSelectedDayKey(null);
              }}
              periodLabel={periodScoped.periodLabel}
              totalSummary={periodSummary}
              passengerCount={passengers.length}
              activePassengerFilter={syncedPassengerFilter}
              onOpenPassengerDirectory={openDirectoryForFilter}
              onClearPassengerFilter={() => setActivePassengerFilter(null)}
            />

            {/* Overview Strip: Period (Toàn thời gian) + Aligned Icon & Label Metrics */}
            <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <div className="px-3.5 sm:px-4 py-2.5 bg-slate-50/75 border-b border-slate-100 flex items-center justify-between gap-2 text-xs">
                <div className="inline-flex items-center gap-1.5 font-semibold text-slate-800 min-w-0 leading-none">
                  <IconCalendar className="w-3.5 h-3.5 text-[#008080] shrink-0" />
                  <span className="truncate leading-tight">
                    {activeDayGroup
                      ? activeDayGroup.dayTitle
                      : periodScoped.periodLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    showIconTip(`Số chuyến: ${summaryScope.receiptCount}`)
                  }
                  className="inline-flex items-center gap-1.5 font-semibold text-slate-700 tabular-nums shrink-0 leading-none"
                  title="Số chuyến"
                  aria-label={`Số chuyến: ${summaryScope.receiptCount}`}
                >
                  <IconCar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>{summaryScope.receiptCount}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                <div className="p-3 sm:p-3.5 min-w-0 border-r sm:border-r-0 border-slate-100">
                  <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-600 leading-none max-w-full">
                    <IconDollar className="w-3.5 h-3.5 text-[#008080] shrink-0" />
                    <span className="truncate leading-tight">Thực nhận</span>
                  </div>
                  <div className="text-[15px] sm:text-base font-bold text-[#007070] tabular-nums mt-1.5 truncate">
                    {formatVndCompact(summaryScope.totalReceived)}
                  </div>
                </div>

                <div className="p-3 sm:p-3.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-600 leading-none max-w-full">
                    {scopePromoKind === 'free' ? (
                      <IconGift className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <IconSale className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    )}
                    <span className="truncate leading-tight">Giảm giá</span>
                  </div>
                  <div className="text-[15px] sm:text-base font-bold text-slate-900 tabular-nums mt-1.5 truncate">
                    {summaryScope.totalDiscount > 0
                      ? `-${formatVndCompact(summaryScope.totalDiscount)}`
                      : '0đ'}
                  </div>
                </div>

                <div className="p-3 sm:p-3.5 min-w-0 border-r sm:border-r-0 border-slate-100">
                  <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 leading-none max-w-full">
                    <IconReceipt className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate leading-tight">Tổng gốc</span>
                  </div>
                  <div className="text-[15px] sm:text-base font-semibold text-slate-700 tabular-nums mt-1.5 truncate">
                    {formatVndCompact(summaryScope.totalBeforeDiscount)}
                  </div>
                </div>

                <div className="p-3 sm:p-3.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 leading-none max-w-full">
                    <IconMap className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    <span className="truncate leading-tight">Quãng đường</span>
                  </div>
                  <div
                    data-testid="summary-scope-km"
                    className="text-[15px] sm:text-base font-bold text-sky-700 tabular-nums mt-1.5 truncate"
                  >
                    {summaryScope.totalDistanceKm.toFixed(1)} km
                  </div>
                </div>
              </div>
            </div>

            {/* Clean Daily Breakdown List (Header has IconCalendar -> Rows omit duplicate IconCalendar) */}
            {dailyGroups.length > 0 && (
              <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
                <div className="px-3.5 sm:px-4 py-2.5 bg-slate-50/75 border-b border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 min-w-0">
                    <IconCalendar className="w-3.5 h-3.5 text-[#008080]" />
                    <span className="truncate">Theo ngày</span>
                    <span className="font-normal text-slate-500 tabular-nums shrink-0">
                      ({dailyGroups.length})
                    </span>
                  </div>
                  {activeDayKey && (
                    <button
                      type="button"
                      onClick={() => setSelectedDayKey(null)}
                      className="min-h-[30px] px-2.5 rounded-lg text-xs font-semibold text-[#007070] hover:bg-teal-50 transition-colors shrink-0"
                    >
                      Tất cả
                    </button>
                  )}
                </div>

                <div className="divide-y divide-slate-100">
                  {dailyGroups.map((group) => {
                    const isSelected = activeDayKey === group.dayKey;
                    const groupPromo = classifySummaryPromotion(
                      group.totalReceived,
                      group.totalDiscount
                    );
                    return (
                      <button
                        key={group.dayKey}
                        type="button"
                        onClick={() =>
                          setSelectedDayKey((prev) =>
                            prev === group.dayKey ? null : group.dayKey
                          )
                        }
                        className={`w-full min-h-[58px] px-3.5 sm:px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                          isSelected
                            ? 'bg-teal-50/75'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-[13.5px] font-semibold truncate ${
                              isSelected ? 'text-[#007070]' : 'text-slate-900'
                            }`}
                          >
                            {group.dayTitle}
                          </div>
                          <div className="mt-1 flex items-center gap-3 text-[11.5px] text-slate-500 tabular-nums">
                            <span
                              className="inline-flex items-center gap-1 shrink-0"
                              title={`Số chuyến: ${group.receipts.length}`}
                            >
                              <IconCar className="w-3.5 h-3.5 text-slate-400" />
                              <span>{group.receipts.length}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 text-sky-700 font-medium shrink-0"
                              title={`Quãng đường: ${group.totalDistanceKm.toFixed(1)} km`}
                            >
                              <IconMap className="w-3.5 h-3.5 text-sky-600" />
                              <span>{group.totalDistanceKm.toFixed(1)} km</span>
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums space-y-1">
                          <div
                            className="inline-flex items-center justify-end gap-0.5 text-[14px] font-bold text-[#007070]"
                            title="Thực nhận"
                          >
                            <IconDollar className="w-3.5 h-3.5" />
                            <span>{formatVndCompact(group.totalReceived)}</span>
                          </div>
                          {groupPromo !== 'none' && (
                            <div className="flex items-center justify-end mt-0.5">
                              <PromoInlineIcon
                                kind={groupPromo}
                                discountAmount={group.totalDiscount}
                                showAmount
                              />
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

      {/* Empty / Receipt List Section */}
      {visibleGroups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <IconHistory className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <div className="text-sm font-semibold text-slate-700">
            {history.length === 0
              ? 'Chưa có biên lai'
              : searched.length > 0
                ? 'Không có biên lai trong khoảng thời gian này'
                : syncedPassengerFilter
                  ? `Chưa có biên lai gắn với "${syncedPassengerFilter.name}"`
                  : 'Không tìm thấy'}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {history.length === 0
              ? 'Biên lai đã quét hoặc in sẽ tự lưu tại đây.'
              : searched.length > 0
                ? 'Thử chọn Tuần, Tháng hoặc Tất cả trên biểu đồ cột.'
                : syncedPassengerFilter
                  ? 'Chọn người đi trực tiếp ở từng hóa đơn hoặc bỏ lọc.'
                  : 'Thử từ khóa khác để tìm kiếm biên lai.'}
          </p>
          {syncedPassengerFilter && searched.length === 0 && (
            <button
              type="button"
              onClick={() => setActivePassengerFilter(null)}
              className="mt-3 min-h-[38px] px-3.5 rounded-xl border border-teal-200 bg-teal-50 text-xs font-semibold text-[#007070] hover:bg-teal-100 transition-colors"
            >
              Bỏ lọc người đi
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleGroups.map((group) => {
            const groupPromo = classifySummaryPromotion(
              group.totalReceived,
              group.totalDiscount
            );

            return (
              <div key={group.dayKey} className="space-y-2.5">
                {/* Soft Glass Day Group Header */}
                <div className="rounded-2xl bg-gradient-to-r from-white via-teal-50/35 to-sky-50/35 border border-slate-200/80 px-3.5 sm:px-4 py-2.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs">
                  <div className="inline-flex items-center gap-1.5 font-semibold text-slate-800 min-w-0 leading-none">
                    <IconCalendar className="w-3.5 h-3.5 text-[#008080] shrink-0" />
                    <span className="truncate leading-tight">{group.dayTitle}</span>
                  </div>
                  <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-slate-600 tabular-nums">
                    <span
                      className="inline-flex items-center gap-1 shrink-0 leading-none"
                      title="Số chuyến"
                    >
                      <IconCar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{group.receipts.length}</span>
                    </span>
                    <span
                      className="inline-flex items-center gap-1 font-medium text-sky-700 shrink-0 leading-none"
                      title="Quãng đường"
                    >
                      <IconMap className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      <span>{group.totalDistanceKm.toFixed(1)} km</span>
                    </span>
                    <span
                      className="inline-flex items-center gap-0.5 font-bold text-[#007070] shrink-0 leading-none"
                      title="Tổng tiền thực nhận"
                    >
                      <IconDollar className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatVndCompact(group.totalReceived)}</span>
                    </span>
                    {groupPromo !== 'none' && (
                      <PromoInlineIcon
                        kind={groupPromo}
                        discountAmount={group.totalDiscount}
                        showAmount
                      />
                    )}
                  </div>
                </div>

                {/* Elevated Individual Receipt Cards */}
                <div className="space-y-3">
                  {group.receipts.map((item) => {
                    const promo = classifyReceiptPromotion(item);
                    const { timeLabel } = splitReceiptDateTime(item);
                    const validity = getReceiptValidityStatus(item);
                    const passengerInfo = resolveReceiptPassengerDisplay(
                      item,
                      passengers
                    );
                    const isEditingPassenger = editingReceiptId === item.id;
                    const hasPassenger = passengerInfo.hasPassenger;
                    const isPassengerExpanded =
                      hasPassenger &&
                      (expandedPassengerIds.has(item.id) || isEditingPassenger);

                    return (
                      <div
                        key={item.id}
                        className="rounded-[20px] bg-gradient-to-b from-white to-[#fafdfe] border border-slate-200/80 p-3.5 sm:p-4 space-y-3 shadow-[0_4px_18px_-6px_rgba(15,23,42,0.07),0_1px_3px_rgba(15,23,42,0.03)] hover:border-teal-200/80 hover:shadow-[0_8px_24px_-6px_rgba(0,128,128,0.11),0_2px_6px_rgba(15,23,42,0.04)] transition-all duration-200"
                      >
                        {/* Row 1: Amount + Inline Promo + Order ID + Status Icon */}
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1">
                              <button
                                type="button"
                                onClick={() =>
                                  showIconTip(
                                    `Tổng tiền: ${item.total_pay_display || '0đ'}`
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[17px] sm:text-[18px] font-bold text-[#006e6e] tabular-nums tracking-tight leading-none"
                                title="Tổng tiền"
                              >
                                <IconDollar className="w-[18px] h-[18px] text-[#008080] shrink-0" />
                                <span>{item.total_pay_display || '0đ'}</span>
                              </button>

                              {promo.kind !== 'none' && (
                                <PromoInlineIcon
                                  kind={promo.kind}
                                  discountAmount={promo.discountAmount}
                                  showAmount={promo.discountAmount > 0}
                                  size="md"
                                />
                              )}
                            </div>

                            <div className="text-[13px] font-semibold text-slate-700 break-words leading-snug">
                              {item.order_id || 'Chưa có mã chuyến'}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              showIconTip(
                                validity === 'success'
                                  ? 'Thành công · Hóa đơn hợp lệ'
                                  : 'Thất bại · Thiếu thông tin hóa đơn'
                              )
                            }
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-transform active:scale-95 ${
                              validity === 'success'
                                ? 'bg-emerald-50/90 border-emerald-200/80 text-emerald-600'
                                : 'bg-amber-50/90 border-amber-200/80 text-amber-600'
                            }`}
                            title={
                              validity === 'success'
                                ? 'Thành công · Hóa đơn hợp lệ'
                                : 'Thất bại · Thiếu thông tin hóa đơn'
                            }
                            aria-label={
                              validity === 'success' ? 'Thành công' : 'Thất bại'
                            }
                          >
                            {validity === 'success' ? (
                              <IconSuccess className="w-3.5 h-3.5" />
                            ) : (
                              <IconWarning className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {/* Row 2: Time & Distance + Compact Passenger Icon Trigger (ONLY when passenger exists) */}
                        <div>
                          <div className="flex items-center justify-between gap-2 min-h-[28px]">
                            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums leading-none min-w-0">
                              <button
                                type="button"
                                onClick={() => showIconTip(`Giờ in: ${timeLabel}`)}
                                className="inline-flex items-center gap-1.5 whitespace-nowrap text-slate-600 font-medium leading-none"
                                title={`Giờ in: ${timeLabel}`}
                                aria-label={`Giờ in: ${timeLabel}`}
                              >
                                <IconClock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>{timeLabel}</span>
                              </button>
                              <span
                                aria-hidden="true"
                                className="h-3 w-px bg-slate-200/90 shrink-0"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  showIconTip(
                                    `Quãng đường: ${item.distance_display || '0km'}`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold text-sky-700 leading-none"
                                title={`Quãng đường: ${item.distance_display || '0km'}`}
                                aria-label={`Quãng đường: ${item.distance_display || '0km'}`}
                              >
                                <IconMap className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                <span>{item.distance_display || '0km'}</span>
                              </button>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {hasPassenger && (
                                <button
                                  type="button"
                                  onClick={() => togglePassengerExpanded(item.id)}
                                  aria-expanded={isPassengerExpanded}
                                  aria-label={
                                    isPassengerExpanded
                                      ? 'Thu gọn thông tin người đi'
                                      : 'Xem thông tin người đi'
                                  }
                                  title={
                                    isPassengerExpanded
                                      ? 'Thu gọn thông tin người đi'
                                      : 'Thông tin người đi'
                                  }
                                  className={`relative w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 active:scale-90 before:content-[''] before:absolute before:-inset-1.5 ${
                                    isPassengerExpanded
                                      ? 'bg-[#008080] text-white shadow-[0_2px_8px_rgba(0,128,128,0.28)]'
                                      : 'bg-teal-50/95 text-[#007070] hover:bg-teal-100/90'
                                  }`}
                                >
                                  {isPassengerExpanded ? (
                                    <IconUserCheck className="w-3.5 h-3.5" />
                                  ) : (
                                    <IconUser className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => openQuickAssignPassenger(item.id)}
                                aria-label={
                                  hasPassenger
                                    ? `Đổi hoặc thêm nhanh người đi cho hóa đơn ${item.order_id || ''}`
                                    : `Thêm nhanh người đi vào hóa đơn ${item.order_id || ''}`
                                }
                                title={
                                  hasPassenger
                                    ? 'Đổi / thêm nhanh người đi'
                                    : 'Thêm nhanh người đi'
                                }
                                data-quick-assign-passenger={item.id}
                                className={`relative w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 active:scale-90 before:content-[''] before:absolute before:-inset-1.5 border ${
                                  hasPassenger
                                    ? 'bg-slate-100/90 border-slate-200/70 text-slate-600 hover:bg-teal-50 hover:text-[#007070] hover:border-teal-200/70'
                                    : 'bg-teal-50/95 border-teal-200/70 text-[#007070] hover:bg-teal-100/90'
                                }`}
                              >
                                <IconUserPlus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Smooth Expandable Passenger Details Drawer (0px height & margin when collapsed) */}
                          {hasPassenger && (
                            <div
                              className="apk-accordion"
                              data-open={isPassengerExpanded ? 'true' : 'false'}
                              aria-hidden={!isPassengerExpanded}
                            >
                              <div className="apk-accordion-inner">
                                <div className="mt-2.5 rounded-2xl bg-slate-50/85 px-3 py-2.5 space-y-2 text-xs">
                                  {isEditingPassenger ? (
                                    <div className="space-y-2">
                                      <form
                                        onSubmit={(e) => {
                                          e.preventDefault();
                                          saveInlinePassenger(
                                            item.id,
                                            passengerDraft
                                          );
                                        }}
                                        className="flex items-center gap-1.5"
                                      >
                                        <div className="relative flex-1 min-w-0">
                                          <IconUser className="w-4 h-4 text-[#008080] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                          <input
                                            type="text"
                                            value={passengerDraft}
                                            onChange={(e) => {
                                              setPassengerDraft(e.target.value);
                                              if (passengerError)
                                                setPassengerError(null);
                                            }}
                                            placeholder="Nhập tên người đi..."
                                            aria-label="Tên người đi"
                                            maxLength={80}
                                            autoFocus
                                            className="w-full min-h-[38px] rounded-xl border border-slate-200 bg-white pl-8 pr-7 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                                          />
                                          {passengerDraft && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setPassengerDraft('');
                                                setPassengerError(null);
                                              }}
                                              aria-label="Xóa chữ đang nhập"
                                              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700"
                                            >
                                              <IconClose className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            openDirectoryForReceipt(item.id)
                                          }
                                          aria-label="Mở danh bạ người đi"
                                          title="Chọn từ danh bạ người đi"
                                          className="min-h-[38px] min-w-[38px] rounded-xl bg-white text-[#007070] hover:bg-teal-50 flex items-center justify-center transition-colors shrink-0"
                                        >
                                          <IconUsers className="w-4 h-4" />
                                        </button>

                                        <button
                                          type="submit"
                                          aria-label="Lưu tên người đi"
                                          title="Lưu người đi"
                                          className="min-h-[38px] min-w-[38px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white flex items-center justify-center transition-colors shrink-0"
                                        >
                                          <IconCheck className="w-4 h-4" />
                                        </button>

                                        <button
                                          type="button"
                                          onClick={cancelInlinePassengerEdit}
                                          aria-label="Hủy"
                                          title="Hủy"
                                          className="min-h-[38px] min-w-[38px] rounded-xl bg-white text-slate-500 hover:bg-slate-100 flex items-center justify-center transition-colors shrink-0"
                                        >
                                          <IconClose className="w-4 h-4" />
                                        </button>
                                      </form>

                                      {passengerError && (
                                        <p
                                          role="alert"
                                          className="text-[11px] font-medium text-red-600 px-0.5"
                                        >
                                          {passengerError}
                                        </p>
                                      )}

                                      {inlineSuggestions.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                          <span className="text-[10.5px] font-medium text-slate-400">
                                            Gợi ý:
                                          </span>
                                          {inlineSuggestions.map((entry) => (
                                            <button
                                              key={entry.id}
                                              type="button"
                                              onClick={() => {
                                                onAssignReceiptPassenger(
                                                  item.id,
                                                  {
                                                    id: entry.id,
                                                    name: entry.name,
                                                  }
                                                );
                                                cancelInlinePassengerEdit();
                                              }}
                                              className="min-h-[28px] px-2.5 py-1 rounded-lg bg-white hover:bg-teal-50 text-[11px] font-medium text-slate-700 hover:text-[#007070] transition-colors truncate max-w-[160px]"
                                            >
                                              {entry.name}
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <IconUserCheck className="w-3.5 h-3.5 text-[#008080] shrink-0" />
                                          <span className="font-semibold text-[12.5px] text-slate-900 truncate">
                                            {passengerInfo.name || 'Người đi'}
                                          </span>
                                        </div>

                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              startInlinePassengerEdit(item)
                                            }
                                            aria-label="Sửa tên người đi"
                                            title="Sửa người đi"
                                            className="w-7 h-7 rounded-lg hover:bg-white text-slate-400 hover:text-[#007070] flex items-center justify-center transition-colors"
                                          >
                                            <IconEdit className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openDirectoryForReceipt(item.id)
                                            }
                                            aria-label="Chọn từ danh bạ người đi"
                                            title="Chọn từ danh bạ"
                                            className="w-7 h-7 rounded-lg hover:bg-white text-slate-400 hover:text-[#007070] flex items-center justify-center transition-colors"
                                          >
                                            <IconUsers className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setExpandedPassengerIds(
                                                (prev) => {
                                                  const next = new Set(prev);
                                                  next.delete(item.id);
                                                  return next;
                                                }
                                              );
                                              onAssignReceiptPassenger(
                                                item.id,
                                                null
                                              );
                                            }}
                                            aria-label={`Bỏ tên người đi khỏi hóa đơn ${item.order_id || ''}`}
                                            title="Gỡ người đi khỏi hóa đơn"
                                            className="w-7 h-7 rounded-lg hover:bg-white text-slate-400 hover:text-red-600 flex items-center justify-center transition-colors"
                                          >
                                            <IconClose className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      {passengerInfo.phone && (
                                        <div className="flex items-center gap-2 min-w-0">
                                          <IconPhone className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                          <a
                                            href={`tel:${passengerInfo.phone.replace(/[^\d+]/g, '')}`}
                                            className="text-xs font-medium text-[#007070] hover:underline tabular-nums truncate"
                                          >
                                            {passengerInfo.phone}
                                          </a>
                                        </div>
                                      )}

                                      {passengerInfo.note && (
                                        <div className="flex items-start gap-2 min-w-0">
                                          <IconFileText className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                                          <span className="text-[11.5px] text-slate-600 leading-relaxed break-words">
                                            {passengerInfo.note}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Row 3: Distinct Route Zone (Pickup -> Dropoff) */}
                        <div className="rounded-2xl bg-slate-50/80 border border-slate-200/60 px-3 py-2.5 space-y-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              showIconTip(
                                `Điểm đón: ${item.pickup || 'Chưa có'}`
                              )
                            }
                            className="w-full flex items-center gap-2 min-w-0 text-left"
                            title={`Điểm đón: ${item.pickup || 'Chưa có'}`}
                            aria-label={`Điểm đón: ${item.pickup || 'Chưa có'}`}
                          >
                            <IconLocation className="w-4 h-4 text-[#008080] shrink-0" />
                            <span className="truncate text-slate-800 font-medium leading-snug">
                              {item.pickup || '---'}
                            </span>
                          </button>
                          <div className="border-t border-slate-200/60 ml-6" />
                          <button
                            type="button"
                            onClick={() =>
                              showIconTip(
                                `Điểm đến: ${item.dropoff || 'Chưa có'}`
                              )
                            }
                            className="w-full flex items-center gap-2 min-w-0 text-left"
                            title={`Điểm đến: ${item.dropoff || 'Chưa có'}`}
                            aria-label={`Điểm đến: ${item.dropoff || 'Chưa có'}`}
                          >
                            <IconFlag className="w-4 h-4 text-amber-600 shrink-0" />
                            <span className="truncate text-slate-700 font-medium leading-snug">
                              {item.dropoff || '---'}
                            </span>
                          </button>
                        </div>

                        {/* Row 5: Uniform 4-Icon Action Toolbar (Chi tiết | Chia sẻ | In hóa đơn | Xóa) */}
                        <div className="grid grid-cols-4 gap-2 pt-2.5 border-t border-slate-100/90">
                          <button
                            type="button"
                            onClick={() => setDetailReceipt(item)}
                            aria-label="Chi tiết"
                            title="Chi tiết"
                            className="min-h-[42px] rounded-[14px] border border-slate-200/70 bg-slate-50/90 hover:bg-slate-100 active:scale-[0.96] text-slate-600 hover:text-slate-900 flex items-center justify-center transition-all duration-150"
                          >
                            <IconInfo className="w-[18px] h-[18px]" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setShareReceipt(item)}
                            aria-label="Chia sẻ"
                            title="Chia sẻ"
                            className="min-h-[42px] rounded-[14px] border border-sky-200/65 bg-sky-50/80 hover:bg-sky-100/80 active:scale-[0.96] text-sky-600 hover:text-sky-700 flex items-center justify-center transition-all duration-150"
                          >
                            <IconShare className="w-[18px] h-[18px]" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectReceipt(item)}
                            aria-label="In hóa đơn"
                            title="In hóa đơn"
                            className="min-h-[42px] rounded-[14px] border border-teal-200/70 bg-teal-50/90 hover:bg-teal-100/85 active:scale-[0.96] text-[#007070] flex items-center justify-center transition-all duration-150"
                          >
                            <IconPrinter className="w-[18px] h-[18px]" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setPendingDeleteReceipt(item)}
                            aria-label="Xóa"
                            title="Xóa"
                            className="min-h-[42px] rounded-[14px] border border-slate-200/70 bg-slate-50/90 hover:bg-red-50 hover:border-red-200/75 active:scale-[0.96] text-slate-400 hover:text-red-600 flex items-center justify-center transition-all duration-150"
                          >
                            <IconDelete className="w-[18px] h-[18px]" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Passenger Directory Modal */}
      <PassengerDirectoryModal
        isOpen={directoryOpen}
        onClose={() => {
          setDirectoryOpen(false);
          setDirectoryPickReceiptId(null);
        }}
        passengers={passengers}
        history={history}
        pickTargetReceipt={directoryPickTarget}
        onPickPassenger={(receiptId, passenger) => {
          onAssignReceiptPassenger(receiptId, passenger);
        }}
        activePassengerFilterId={syncedPassengerFilter?.id}
        activePassengerFilterName={syncedPassengerFilter?.name}
        onAddPassenger={onAddPassenger}
        onUpdatePassenger={onUpdatePassenger}
        onDeletePassenger={onDeletePassenger}
        onSelectFilterPassenger={(entry) =>
          setActivePassengerFilter(
            entry ? { id: entry.id, name: entry.name } : null
          )
        }
      />

      {/* Quick Assign / Add Passenger Popup */}
      <AssignPassengerModal
        receipt={quickAssignTarget}
        passengers={passengers}
        onClose={() => setQuickAssignReceiptId(null)}
        onAddPassenger={onAddPassenger}
        onAssign={(receiptId, passenger) => {
          onAssignReceiptPassenger(receiptId, passenger);
          showToast(
            'success',
            passenger?.name
              ? `Đã gắn "${passenger.name}" vào hóa đơn.`
              : 'Đã gỡ người đi khỏi hóa đơn.'
          );
        }}
        onOpenDirectory={() => {
          if (quickAssignTarget) {
            openDirectoryForReceipt(quickAssignTarget.id);
          } else {
            openDirectoryForFilter();
          }
        }}
      />

      {/* Receipt Detail Popup (Centered Modal matching system-wide AppPopup style; Read-Only) */}
      <AppPopup
        isOpen={Boolean(detailReceipt)}
        onClose={() => setDetailReceipt(null)}
        variant="center"
        surface="glass"
        size="md"
        zIndexClass="z-50"
        icon={<IconInfo className="w-5 h-5" />}
        iconTone="brand"
        title="Chi tiết hóa đơn"
        subtitle={detailReceipt?.order_id || 'Chưa có mã chuyến'}
        bodyClassName="p-3.5 sm:p-5 space-y-3"
        footer={
          detailReceipt && (
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = detailReceipt;
                  setDetailReceipt(null);
                  setShareReceipt(target);
                }}
                aria-label="Chia sẻ"
                className="min-h-[44px] rounded-[14px] border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] active:scale-[0.98] text-slate-800 dark:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
              >
                <IconShare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>Chia sẻ</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = detailReceipt;
                  setDetailReceipt(null);
                  onSelectReceipt(target);
                }}
                aria-label="In hóa đơn"
                className="col-span-2 min-h-[44px] rounded-[14px] bg-[#008080] hover:bg-[#006a6a] active:scale-[0.98] text-white text-xs font-semibold shadow-[0_4px_14px_rgba(0,128,128,0.24)] flex items-center justify-center gap-1.5 transition-all"
              >
                <IconPrinter className="w-4 h-4 shrink-0" />
                <span>In hóa đơn</span>
              </button>
            </div>
          )
        }
      >
        {detailReceipt && detailPromo && detailTime && (
          <div className="space-y-3">
            {/* Highlight Total & Status */}
            <div className="rounded-2xl bg-gradient-to-br from-teal-50/75 via-white to-sky-50/45 dark:from-teal-500/10 dark:via-white/[0.04] dark:to-sky-500/10 border border-teal-200/65 dark:border-white/10 p-3.5 sm:p-4 flex items-center justify-between gap-3 shadow-[0_2px_10px_-4px_rgba(0,128,128,0.12)]">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xl font-bold text-[#007070] dark:text-teal-300 tabular-nums truncate">
                  <IconDollar className="w-5 h-5 shrink-0" />
                  <span>{detailReceipt.total_pay_display || '0đ'}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {detailPromo.kind !== 'none' && (
                  <PromoInlineIcon kind={detailPromo.kind} size="md" />
                )}
                <span
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center border ${
                    detailStatus === 'success'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                      : 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                  }`}
                  title={
                    detailStatus === 'success'
                      ? 'Thành công · Hóa đơn hợp lệ'
                      : 'Thất bại · Thiếu thông tin'
                  }
                  aria-label={detailStatus === 'success' ? 'Thành công' : 'Thất bại'}
                >
                  {detailStatus === 'success' ? (
                    <IconSuccess className="w-3.5 h-3.5" />
                  ) : (
                    <IconWarning className="w-3.5 h-3.5" />
                  )}
                </span>
              </div>
            </div>

            {/* Key Info Strip (Icon-Only Headers) */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div
                className="rounded-2xl bg-slate-50/90 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/10 p-2.5 sm:p-3"
                title="Ngày"
              >
                <IconCalendar className="w-3.5 h-3.5 text-slate-400" />
                <div className="font-semibold text-slate-900 dark:text-white tabular-nums mt-1.5 truncate">
                  {detailTime.dateLabel}
                </div>
              </div>

              <div
                className="rounded-2xl bg-slate-50/90 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/10 p-2.5 sm:p-3"
                title="Giờ"
              >
                <IconClock className="w-3.5 h-3.5 text-slate-400" />
                <div className="font-semibold text-slate-900 dark:text-white tabular-nums mt-1.5 truncate">
                  {detailTime.timeLabel}
                </div>
              </div>

              <div
                className="rounded-2xl bg-slate-50/90 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/10 p-2.5 sm:p-3"
                title="Quãng đường"
              >
                <IconMap className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <div className="font-semibold text-sky-700 dark:text-sky-300 tabular-nums mt-1.5 truncate">
                  {detailReceipt.distance_display || '0km'}
                </div>
              </div>
            </div>

            {/* Full Route (Icon-Only Prefix) */}
            <div className="rounded-2xl bg-white/85 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/10 divide-y divide-slate-100 dark:divide-white/10 text-xs">
              <div className="p-3 flex items-start gap-2.5" title="Điểm đón">
                <IconLocation className="w-4 h-4 text-[#008080] mt-0.5 shrink-0" />
                <div className="min-w-0 font-medium text-slate-900 dark:text-white break-words leading-relaxed">
                  {detailReceipt.pickup || '---'}
                </div>
              </div>
              <div className="p-3 flex items-start gap-2.5" title="Điểm đến">
                <IconFlag className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <div className="min-w-0 font-medium text-slate-900 dark:text-white break-words leading-relaxed">
                  {detailReceipt.dropoff || '---'}
                </div>
              </div>
            </div>

            {/* Financial Breakdown */}
            <div className="rounded-2xl bg-white/85 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/10 p-3.5 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Giá cước</span>
                <span className="font-medium text-slate-900 dark:text-white">
                  {detailReceipt.base_fee_display || '0đ'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Dịch vụ cộng thêm</span>
                <span className="font-medium text-slate-900 dark:text-white">
                  {detailReceipt.addons_fee_display || '0đ'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Phụ phí</span>
                <span className="font-medium text-slate-900 dark:text-white">
                  {detailReceipt.surcharge_fee_display || '0đ'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Giảm giá</span>
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  {detailReceipt.discount_display || '0đ'}
                </span>
              </div>
              <div className="pt-2.5 border-t border-slate-100 dark:border-white/10 flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Thành tiền
                </span>
                <span className="text-[13px] font-bold text-[#007070] dark:text-teal-300">
                  {detailReceipt.total_pay_display || '0đ'}
                </span>
              </div>
            </div>

            {/* Metadata Footer Info */}
            {(detailReceipt.passengerName ||
              detailPassengerInfo?.hasPassenger ||
              detailReceipt.driver_name ||
              detailReceipt.vehicle_license_plate) && (
              <div className="rounded-2xl bg-slate-50/80 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/10 px-3.5 py-2.5 space-y-1.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                {(detailReceipt.passengerName || detailPassengerInfo?.name) && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Người đi</span>
                    <span className="font-semibold text-[#007070] dark:text-teal-300 truncate">
                      {detailReceipt.passengerName || detailPassengerInfo?.name}
                    </span>
                  </div>
                )}
                {detailPassengerInfo?.phone && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Số điện thoại</span>
                    <a
                      href={`tel:${detailPassengerInfo.phone.replace(/[^\d+]/g, '')}`}
                      className="font-medium text-[#007070] dark:text-teal-300 tabular-nums hover:underline truncate"
                    >
                      {detailPassengerInfo.phone}
                    </a>
                  </div>
                )}
                {detailPassengerInfo?.note && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Ghi chú</span>
                    <span className="font-medium text-right break-words">
                      {detailPassengerInfo.note}
                    </span>
                  </div>
                )}
                {detailReceipt.driver_name && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Tài xế</span>
                    <span className="font-medium truncate">
                      {detailReceipt.driver_name}
                    </span>
                  </div>
                )}
                {detailReceipt.vehicle_license_plate && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Biển số</span>
                    <span className="font-medium truncate">
                      {detailReceipt.vehicle_license_plate}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </AppPopup>

      {/* Share Receipt Popup */}
      <AppPopup
        isOpen={Boolean(shareReceipt)}
        onClose={() => {
          if (!sharingAction) setShareReceipt(null);
        }}
        variant="sheet"
        surface="flat"
        size="sm"
        icon={<IconShare className="w-5 h-5" />}
        iconTone="sky"
        title="Chia sẻ hóa đơn"
        subtitle={
          shareReceipt
            ? `${shareReceipt.order_id || 'Hóa đơn'} · ${shareReceipt.total_pay_display || '0đ'}`
            : ''
        }
        bodyClassName="p-4 space-y-3"
      >
        {shareReceipt && (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={sharingAction !== null}
              onClick={() => void handleShareViaChannel(shareReceipt, 'zalo')}
              className="min-h-[78px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.06] hover:bg-sky-50 active:scale-[0.97] disabled:opacity-50 flex flex-col items-center justify-center gap-1.5 transition-all"
            >
              {sharingAction === 'zalo' ? (
                <IconLoading className="w-5 h-5 animate-spin text-sky-600" />
              ) : (
                <IconMessage className="w-5 h-5 text-sky-600" />
              )}
              <span className="text-xs font-semibold text-slate-800 dark:text-white">
                Zalo
              </span>
            </button>

            <button
              type="button"
              disabled={sharingAction !== null}
              onClick={() => void handleShareViaChannel(shareReceipt, 'mail')}
              className="min-h-[78px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.06] hover:bg-teal-50 active:scale-[0.97] disabled:opacity-50 flex flex-col items-center justify-center gap-1.5 transition-all"
            >
              {sharingAction === 'mail' ? (
                <IconLoading className="w-5 h-5 animate-spin text-[#008080]" />
              ) : (
                <IconMail className="w-5 h-5 text-[#008080]" />
              )}
              <span className="text-xs font-semibold text-slate-800 dark:text-white">
                Email
              </span>
            </button>

            <button
              type="button"
              disabled={sharingAction !== null}
              onClick={() => void handleCopySummary(shareReceipt)}
              className="min-h-[78px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.06] hover:bg-slate-100 active:scale-[0.97] disabled:opacity-50 flex flex-col items-center justify-center gap-1.5 transition-all"
            >
              {sharingAction === 'copy' ? (
                <IconLoading className="w-5 h-5 animate-spin text-slate-600" />
              ) : (
                <IconCopy className="w-5 h-5 text-slate-700 dark:text-slate-200" />
              )}
              <span className="text-xs font-semibold text-slate-800 dark:text-white">
                Sao chép
              </span>
            </button>
          </div>
        )}
      </AppPopup>

      {/* Single Delete Confirm Popup */}
      <AppConfirmPopup
        isOpen={Boolean(pendingDeleteReceipt)}
        onCancel={() => setPendingDeleteReceipt(null)}
        onConfirm={() => {
          if (pendingDeleteReceipt) {
            onDeleteReceipt(pendingDeleteReceipt.id);
          }
          setPendingDeleteReceipt(null);
        }}
        tone="danger"
        icon={<IconDelete className="w-5 h-5" />}
        title="Xóa biên lai này?"
        description="Biên lai sẽ bị xóa khỏi lịch sử trên thiết bị. Thao tác này không xóa dữ liệu đã sao lưu."
        details={
          pendingDeleteReceipt && (
            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  {pendingDeleteReceipt.order_id || 'Chưa có mã chuyến'}
                </span>
                <span className="font-bold text-[#007070] dark:text-teal-300 tabular-nums shrink-0">
                  {pendingDeleteReceipt.total_pay_display}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {pendingDeleteReceipt.printed_at}
              </div>
            </div>
          )
        }
        confirmLabel="Xóa biên lai"
        cancelLabel="Giữ lại"
      />

      {/* Clear All Confirm Popup */}
      <AppConfirmPopup
        isOpen={showClearAllConfirm}
        onCancel={() => setShowClearAllConfirm(false)}
        onConfirm={() => {
          onClearHistory();
          setShowClearAllConfirm(false);
        }}
        tone="danger"
        icon={<IconDelete className="w-5 h-5" />}
        title="Xóa toàn bộ lịch sử?"
        description={
          <>
            Toàn bộ{' '}
            <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
              {history.length} biên lai
            </span>{' '}
            hiện có trên máy sẽ bị xóa.
          </>
        }
        note="Thao tác này không thể hoàn tác. Bạn nên sao lưu JSON trước khi xóa toàn bộ."
        confirmLabel="Xóa tất cả"
        cancelLabel="Hủy"
      />

      {/* Interactive Touch / Tap Tooltip Pill */}
      {iconTooltip && (
        <div
          role="tooltip"
          className="fixed bottom-[calc(4.75rem+var(--safe-bottom))] md:bottom-[max(1.5rem,var(--safe-bottom))] left-1/2 -translate-x-1/2 z-[85] max-w-[calc(100vw-max(2rem,var(--safe-left)+var(--safe-right)))] px-3.5 py-2 rounded-full bg-slate-900/92 text-white text-xs font-medium shadow-lg backdrop-blur-md pointer-events-none truncate"
        >
          {iconTooltip}
        </div>
      )}
    </div>
  );
};
