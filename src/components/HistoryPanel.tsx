import React, { useMemo, useState } from 'react';
import {
  IconBrand,
  IconCalendar,
  IconChevronDown,
  IconDelete,
  IconHistory,
  IconPrinter,
  IconSearch,
  IconSort,
  IconTrips,
  IconUser,
  IconUserPlus,
  IconUsers,
} from './AppIcons';
import { ReceiptData } from '../types/receipt';
import { parseVndAmount } from '../utils/vietqr';
import {
  BarChartPeriod,
  filterByBarChartPeriod,
  parseDistanceKm,
} from '../utils/analyticsEngine';
import {
  UNASSIGNED_COMPANY_KEY,
  UNASSIGNED_COMPANY_LABEL,
  UNASSIGNED_PASSENGER_KEY,
  UNASSIGNED_PASSENGER_LABEL,
  cleanCompanyName,
  cleanPassengerName,
  getCompanyInitials,
  getPassengerInitials,
  normalizeCompanyKey,
  normalizePassengerKey,
} from '../utils/contactsBridge';
import { PassengerPickerModal } from './PassengerPickerModal';
import { CompanyPickerModal } from './CompanyPickerModal';
import { DaySummary, RevenueChart } from './RevenueChart';

interface HistoryPanelProps {
  history: ReceiptData[];
  onSelectReceipt: (item: ReceiptData) => void;
  onDeleteReceipt: (id: string) => void;
  onClearHistory: () => void;
  onNavigateCreate?: () => void;
  onUpdateReceiptPassenger?: (
    id: string,
    passengerName: string | undefined,
    passengerContactId?: string
  ) => void;
  onUpdateReceiptCompany?: (
    id: string,
    companyName: string | undefined
  ) => void;
}

type HistoryGroupMode = 'day' | 'passenger' | 'company';
type PassengerSortMode = 'recent' | 'name';

interface PassengerGroup {
  passengerKey: string;
  displayName: string;
  isUnassigned: boolean;
  receipts: ReceiptData[];
  totalReceived: number;
  totalDiscount: number;
  totalBeforeDiscount: number;
  totalDistanceKm: number;
  latestTimestamp: number;
  latestDateLabel: string;
}

interface CompanyGroup {
  companyKey: string;
  displayName: string;
  isUnassigned: boolean;
  receipts: ReceiptData[];
  totalReceived: number;
  totalDiscount: number;
  totalBeforeDiscount: number;
  totalDistanceKm: number;
  latestTimestamp: number;
  latestDateLabel: string;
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

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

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

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  history,
  onSelectReceipt,
  onDeleteReceipt,
  onClearHistory,
  onUpdateReceiptPassenger,
  onUpdateReceiptCompany,
}) => {
  const [query, setQuery] = useState('');
  const [groupMode, setGroupMode] = useState<HistoryGroupMode>('day');
  const [passengerSort, setPassengerSort] = useState<PassengerSortMode>('recent');
  const [companySort, setCompanySort] = useState<PassengerSortMode>('recent');
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [selectedPassengerKey, setSelectedPassengerKey] = useState<string | null>(
    null
  );
  const [selectedCompanyKey, setSelectedCompanyKey] = useState<string | null>(
    null
  );
  const [expandedPassengerKeys, setExpandedPassengerKeys] = useState<
    Record<string, boolean>
  >({});
  const [expandedCompanyKeys, setExpandedCompanyKeys] = useState<
    Record<string, boolean>
  >({});
  const [editingReceipt, setEditingReceipt] = useState<ReceiptData | null>(null);
  const [editingCompanyReceipt, setEditingCompanyReceipt] =
    useState<ReceiptData | null>(null);
  const [barPeriod, setBarPeriod] = useState<BarChartPeriod>('all');

  const recentPassengerNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of history) {
      const cleaned = cleanPassengerName(item.passengerName);
      if (!cleaned) continue;
      const key = normalizePassengerKey(cleaned);
      if (!map.has(key)) {
        map.set(key, cleaned);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [history]);

  const recentCompanyNames = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const item of history) {
      const cleaned = cleanCompanyName(item.companyName);
      if (!cleaned) continue;
      const key = normalizeCompanyKey(cleaned);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { name: cleaned, count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'vi')
    );
  }, [history]);

  const searched = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('vi');
    if (!q) return history;
    return history.filter(
      (item) =>
        item.order_id.toLocaleLowerCase('vi').includes(q) ||
        item.driver_name.toLocaleLowerCase('vi').includes(q) ||
        (item.passengerName || '').toLocaleLowerCase('vi').includes(q) ||
        (item.companyName || '').toLocaleLowerCase('vi').includes(q) ||
        item.pickup.toLocaleLowerCase('vi').includes(q) ||
        item.dropoff.toLocaleLowerCase('vi').includes(q) ||
        item.total_pay_display.toLocaleLowerCase('vi').includes(q) ||
        item.printed_at.toLocaleLowerCase('vi').includes(q)
    );
  }, [history, query]);

  const periodScoped = useMemo(
    () => filterByBarChartPeriod(searched, barPeriod),
    [searched, barPeriod]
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
    const source = visibleGroups;
    const totals = source.reduce(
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

  const passengerGroups = useMemo<PassengerGroup[]>(() => {
    const map = new Map<
      string,
      {
        passengerKey: string;
        displayName: string;
        isUnassigned: boolean;
        receipts: ReceiptData[];
        totalReceived: number;
        totalDiscount: number;
        totalDistanceKm: number;
        latestTimestamp: number;
        latestDateLabel: string;
      }
    >();
    const seenIds = new Set<string>();

    for (const item of periodScoped.filtered) {
      if (item.id) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
      }

      const cleanedName = cleanPassengerName(item.passengerName);
      const passengerKey = normalizePassengerKey(cleanedName);
      const isUnassigned = passengerKey === UNASSIGNED_PASSENGER_KEY;
      const displayName = isUnassigned
        ? UNASSIGNED_PASSENGER_LABEL
        : (cleanedName as string);

      const received = parseVndAmount(item.total_pay_display);
      const discount = parseVndAmount(item.discount_display);
      const distanceKm = parseDistanceKm(item.distance_display);
      const parsedDate = parseReceiptDate(item);
      const isoTime = item.created_at_iso ? Date.parse(item.created_at_iso) : NaN;
      const ts = Number.isFinite(isoTime)
        ? isoTime
        : parsedDate
          ? parsedDate.getTime()
          : 0;
      const dateLabel = parsedDate
        ? toDateDisplay(parsedDate)
        : (item.printed_at || '').split(' ')[0] || 'Không rõ ngày';

      const existing = map.get(passengerKey);
      if (existing) {
        existing.receipts.push(item);
        existing.totalReceived += received;
        existing.totalDiscount += discount;
        existing.totalDistanceKm += distanceKm;
        if (ts > existing.latestTimestamp) {
          existing.latestTimestamp = ts;
          existing.latestDateLabel = dateLabel;
        }
      } else {
        map.set(passengerKey, {
          passengerKey,
          displayName,
          isUnassigned,
          receipts: [item],
          totalReceived: received,
          totalDiscount: discount,
          totalDistanceKm: distanceKm,
          latestTimestamp: ts,
          latestDateLabel: dateLabel,
        });
      }
    }

    return Array.from(map.values())
      .map((g) => ({
        ...g,
        totalBeforeDiscount: g.totalReceived + g.totalDiscount,
      }))
      .sort((a, b) => {
        if (a.isUnassigned !== b.isUnassigned) {
          return a.isUnassigned ? 1 : -1;
        }
        if (passengerSort === 'name') {
          return a.displayName.localeCompare(b.displayName, 'vi');
        }
        return b.latestTimestamp - a.latestTimestamp;
      });
  }, [periodScoped.filtered, passengerSort]);

  const activePassengerKey =
    selectedPassengerKey &&
    passengerGroups.some((g) => g.passengerKey === selectedPassengerKey)
      ? selectedPassengerKey
      : null;

  const visiblePassengerGroups = useMemo(() => {
    if (!activePassengerKey) return passengerGroups;
    return passengerGroups.filter((g) => g.passengerKey === activePassengerKey);
  }, [passengerGroups, activePassengerKey]);

  const activePassengerGroup = activePassengerKey
    ? passengerGroups.find((g) => g.passengerKey === activePassengerKey) || null
    : null;

  const companyGroups = useMemo<CompanyGroup[]>(() => {
    const map = new Map<
      string,
      {
        companyKey: string;
        displayName: string;
        isUnassigned: boolean;
        receipts: ReceiptData[];
        totalReceived: number;
        totalDiscount: number;
        totalDistanceKm: number;
        latestTimestamp: number;
        latestDateLabel: string;
      }
    >();
    const seenIds = new Set<string>();

    for (const item of periodScoped.filtered) {
      if (item.id) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
      }

      const cleanedName = cleanCompanyName(item.companyName);
      const companyKey = normalizeCompanyKey(cleanedName);
      const isUnassigned = companyKey === UNASSIGNED_COMPANY_KEY;
      const displayName = isUnassigned
        ? UNASSIGNED_COMPANY_LABEL
        : (cleanedName as string);

      const received = parseVndAmount(item.total_pay_display);
      const discount = parseVndAmount(item.discount_display);
      const distanceKm = parseDistanceKm(item.distance_display);
      const parsedDate = parseReceiptDate(item);
      const isoTime = item.created_at_iso ? Date.parse(item.created_at_iso) : NaN;
      const ts = Number.isFinite(isoTime)
        ? isoTime
        : parsedDate
          ? parsedDate.getTime()
          : 0;
      const dateLabel = parsedDate
        ? toDateDisplay(parsedDate)
        : (item.printed_at || '').split(' ')[0] || 'Không rõ ngày';

      const existing = map.get(companyKey);
      if (existing) {
        existing.receipts.push(item);
        existing.totalReceived += received;
        existing.totalDiscount += discount;
        existing.totalDistanceKm += distanceKm;
        if (ts > existing.latestTimestamp) {
          existing.latestTimestamp = ts;
          existing.latestDateLabel = dateLabel;
        }
      } else {
        map.set(companyKey, {
          companyKey,
          displayName,
          isUnassigned,
          receipts: [item],
          totalReceived: received,
          totalDiscount: discount,
          totalDistanceKm: distanceKm,
          latestTimestamp: ts,
          latestDateLabel: dateLabel,
        });
      }
    }

    return Array.from(map.values())
      .map((g) => ({
        ...g,
        totalBeforeDiscount: g.totalReceived + g.totalDiscount,
      }))
      .sort((a, b) => {
        if (a.isUnassigned !== b.isUnassigned) {
          return a.isUnassigned ? 1 : -1;
        }
        if (companySort === 'name') {
          return a.displayName.localeCompare(b.displayName, 'vi');
        }
        return b.latestTimestamp - a.latestTimestamp;
      });
  }, [periodScoped.filtered, companySort]);

  const activeCompanyKey =
    selectedCompanyKey &&
    companyGroups.some((g) => g.companyKey === selectedCompanyKey)
      ? selectedCompanyKey
      : null;

  const visibleCompanyGroups = useMemo(() => {
    if (!activeCompanyKey) return companyGroups;
    return companyGroups.filter((g) => g.companyKey === activeCompanyKey);
  }, [companyGroups, activeCompanyKey]);

  const activeCompanyGroup = activeCompanyKey
    ? companyGroups.find((g) => g.companyKey === activeCompanyKey) || null
    : null;

  const effectiveSummaryScope = useMemo(() => {
    if (groupMode === 'day') return summaryScope;
    const targetGroups =
      groupMode === 'passenger' ? visiblePassengerGroups : visibleCompanyGroups;
    const totals = targetGroups.reduce(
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
  }, [groupMode, summaryScope, visiblePassengerGroups, visibleCompanyGroups]);

  const togglePassengerExpand = (key: string) => {
    setExpandedPassengerKeys((prev) => ({
      ...prev,
      [key]: !(prev[key] ?? (visiblePassengerGroups.length <= 2 || Boolean(activePassengerKey))),
    }));
  };

  const isPassengerExpanded = (key: string): boolean => {
    if (key in expandedPassengerKeys) return expandedPassengerKeys[key];
    return visiblePassengerGroups.length <= 2 || Boolean(activePassengerKey);
  };

  const toggleCompanyExpand = (key: string) => {
    setExpandedCompanyKeys((prev) => ({
      ...prev,
      [key]: !(prev[key] ?? (visibleCompanyGroups.length <= 2 || Boolean(activeCompanyKey))),
    }));
  };

  const isCompanyExpanded = (key: string): boolean => {
    if (key in expandedCompanyKeys) return expandedCompanyKeys[key];
    return visibleCompanyGroups.length <= 2 || Boolean(activeCompanyKey);
  };

  const assignedPassengerCount = useMemo(
    () => passengerGroups.filter((g) => !g.isUnassigned).length,
    [passengerGroups]
  );

  const assignedCompanyCount = useMemo(
    () => companyGroups.filter((g) => !g.isUnassigned).length,
    [companyGroups]
  );

  const renderReceiptRow = (item: ReceiptData, showFullDate: boolean) => {
    const discountAmount = parseVndAmount(item.discount_display);
    const timePart = showFullDate
      ? item.printed_at || '---'
      : (item.printed_at || '').split(' ')[1] || item.printed_at;
    const passengerLabel = cleanPassengerName(item.passengerName);
    const companyLabel = cleanCompanyName(item.companyName);

    return (
      <div
        key={item.id}
        className="p-3.5 sm:p-4 flex items-start justify-between gap-2.5 sm:gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors"
      >
        <div className="flex-1 min-w-0">
          <button
            type="button"
            onClick={() => onSelectReceipt(item)}
            className="w-full text-left min-w-0"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-white">
                {item.total_pay_display}
              </span>
              {discountAmount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    KM -{formatVnd(discountAmount)}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{item.distance_display}</span>
              <span aria-hidden="true">·</span>
              <span>{timePart}</span>
            </div>
            <div className="text-sm font-medium text-slate-900 dark:text-white truncate mt-1">
              {item.order_id || 'Chưa có mã chuyến'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {item.pickup} → {item.dropoff}
            </div>
          </button>

          {(onUpdateReceiptPassenger || onUpdateReceiptCompany) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
              {onUpdateReceiptPassenger && (
                <button
                  type="button"
                  onClick={() => setEditingReceipt(item)}
                  className={`min-h-[32px] max-w-full inline-flex items-center gap-1.5 text-xs rounded-[10px] px-2.5 transition-colors border ${
                    passengerLabel
                      ? 'font-medium text-[#007070] dark:text-[#5EEAD4] bg-teal-50/75 dark:bg-[#14B8A6]/15 border-teal-200/70 dark:border-[#5EEAD4]/25 hover:bg-teal-100/70 dark:hover:bg-[#14B8A6]/22'
                      : 'text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-white/[0.04] border-black/[0.06] dark:border-white/[0.08] hover:text-[#007070] dark:hover:text-[#5EEAD4] hover:border-teal-200/70'
                  }`}
                >
                  {passengerLabel ? (
                    <IconUser className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <IconUserPlus className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {passengerLabel || 'Người đi'}
                  </span>
                </button>
              )}

              {onUpdateReceiptCompany && (
                <button
                  type="button"
                  onClick={() => setEditingCompanyReceipt(item)}
                  className={`min-h-[32px] max-w-full inline-flex items-center gap-1.5 text-xs rounded-[10px] px-2.5 transition-colors border ${
                    companyLabel
                      ? 'font-medium text-[#5856D6] dark:text-[#A8A6FF] bg-[#5856D6]/[0.08] dark:bg-[#5E5CE6]/18 border-[#5856D6]/20 dark:border-[#A8A6FF]/25 hover:bg-[#5856D6]/14 dark:hover:bg-[#5E5CE6]/25'
                      : 'text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-white/[0.04] border-black/[0.06] dark:border-white/[0.08] hover:text-[#5856D6] dark:hover:text-[#A8A6FF] hover:border-[#5856D6]/25'
                  }`}
                >
                  <IconBrand className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {companyLabel || 'Công ty'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onSelectReceipt(item)}
            aria-label="In hóa đơn"
            title="In hóa đơn"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#008080] dark:text-[#5EEAD4] hover:bg-teal-50 dark:hover:bg-[#14B8A6]/15 transition-colors"
          >
            <IconPrinter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteReceipt(item.id)}
            aria-label="Xóa"
            title="Xóa"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
          >
            <IconDelete className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 truncate">
            Lịch sử hóa đơn
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            {history.length} biên lai · Lưu trên máy
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            title="Xóa tất cả"
            aria-label="Xóa tất cả"
            className="min-h-[40px] px-2.5 sm:px-3 rounded-xl border border-slate-200 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <IconDelete className="w-4 h-4" />
            <span className="hidden sm:inline">Xóa hết</span>
          </button>
        )}
      </div>

      {history.length > 0 && (
        <div className="space-y-3">
          <div className="relative">
            <IconSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã, công ty, người đi, địa chỉ..."
              aria-label="Tìm kiếm biên lai"
              className="w-full min-h-[44px] rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-xl pl-10 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </div>

          {/* Apple iOS 28 Glass 3-Way Segmented Switcher: Ngày / Người đi / Công ty */}
          <div
            role="tablist"
            aria-label="Chế độ nhóm lịch sử hóa đơn"
            className="grid grid-cols-3 p-1 rounded-[18px] border border-black/[0.06] dark:border-white/[0.1] bg-slate-100/85 dark:bg-white/[0.06] backdrop-blur-xl gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={groupMode === 'day'}
              onClick={() => setGroupMode('day')}
              className={`min-h-[40px] px-2 sm:px-3 rounded-[14px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap min-w-0 ${
                groupMode === 'day'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#007070] dark:text-[#5EEAD4] shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <IconCalendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden truncate">Ngày</span>
              <span className="hidden sm:inline truncate">Theo ngày</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={groupMode === 'passenger'}
              onClick={() => setGroupMode('passenger')}
              className={`min-h-[40px] px-2 sm:px-3 rounded-[14px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap min-w-0 ${
                groupMode === 'passenger'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#007070] dark:text-[#5EEAD4] shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <IconUsers className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden truncate">Người đi</span>
              <span className="hidden sm:inline truncate">Theo người đi</span>
              {assignedPassengerCount > 0 && (
                <span className="text-[11px] font-medium opacity-75 tabular-nums hidden sm:inline">
                  ({assignedPassengerCount})
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={groupMode === 'company'}
              onClick={() => setGroupMode('company')}
              className={`min-h-[40px] px-2 sm:px-3 rounded-[14px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap min-w-0 ${
                groupMode === 'company'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#5856D6] dark:text-[#A8A6FF] shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <IconBrand className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden truncate">Công ty</span>
              <span className="hidden sm:inline truncate">Theo công ty</span>
              {assignedCompanyCount > 0 && (
                <span className="text-[11px] font-medium opacity-75 tabular-nums hidden sm:inline">
                  ({assignedCompanyCount})
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {history.length > 0 && searched.length > 0 && (
        <>
          <RevenueChart
            dailyGroups={dailyGroups}
            onSelectDay={(dayKey) =>
              setSelectedDayKey((prev) => (prev === dayKey ? null : dayKey))
            }
            activeDayKey={activeDayKey}
            period={barPeriod}
            onChangePeriod={(nextPeriod) => {
              setBarPeriod(nextPeriod);
              setSelectedDayKey(null);
            }}
            periodLabel={periodScoped.periodLabel}
            totalSummary={periodSummary}
          />

          {/* Tổng quan theo phạm vi đang chọn */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-800 min-w-0 truncate">
                {groupMode === 'passenger'
                  ? activePassengerGroup
                    ? activePassengerGroup.displayName
                    : `${periodScoped.periodLabel} · Theo người đi`
                  : groupMode === 'company'
                    ? activeCompanyGroup
                      ? activeCompanyGroup.displayName
                      : `${periodScoped.periodLabel} · Theo công ty`
                    : activeDayGroup
                      ? activeDayGroup.dayTitle
                      : periodScoped.periodLabel}
              </span>
              <span className="tabular-nums shrink-0 whitespace-nowrap">
                {effectiveSummaryScope.receiptCount} chuyến
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
              <div className="p-3 sm:p-4 min-w-0 border-r sm:border-r-0 border-slate-100">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">Thực nhận</div>
                <div className="text-sm sm:text-lg font-bold text-[#007070] tabular-nums mt-0.5 truncate">
                  {formatVnd(effectiveSummaryScope.totalReceived)}
                </div>
              </div>
              <div className="p-3 sm:p-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">Khuyến mại</div>
                <div className="text-sm sm:text-lg font-bold text-slate-900 tabular-nums mt-0.5 truncate">
                  {effectiveSummaryScope.totalDiscount > 0
                    ? `-${formatVnd(effectiveSummaryScope.totalDiscount)}`
                    : '0đ'}
                </div>
              </div>
              <div className="p-3 sm:p-4 min-w-0 border-r sm:border-r-0 border-slate-100">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">Trước KM</div>
                <div className="text-sm sm:text-lg font-semibold text-slate-700 tabular-nums mt-0.5 truncate">
                  {formatVnd(effectiveSummaryScope.totalBeforeDiscount)}
                </div>
              </div>
              <div className="p-3 sm:p-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate flex items-center gap-1">
                  <IconTrips className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span className="truncate">Km vận doanh</span>
                </div>
                <div
                  data-testid="summary-scope-km"
                  className="text-sm sm:text-lg font-bold text-sky-700 tabular-nums mt-0.5 truncate"
                >
                  {effectiveSummaryScope.totalDistanceKm.toFixed(1)} km
                </div>
              </div>
            </div>
          </div>

          {/* Thống kê thu nhập phân chia theo từng ngày (only in day mode) */}
          {groupMode === 'day' && dailyGroups.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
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
                    className="min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-[#007070] hover:bg-teal-50 transition-colors shrink-0"
                  >
                    Tất cả
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100">
                {dailyGroups.map((group) => {
                  const isSelected = activeDayKey === group.dayKey;
                  return (
                    <button
                      key={group.dayKey}
                      type="button"
                      onClick={() =>
                        setSelectedDayKey((prev) =>
                          prev === group.dayKey ? null : group.dayKey
                        )
                      }
                      className={`w-full min-h-[56px] px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                        isSelected
                          ? 'bg-teal-50/70'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isSelected ? 'text-[#007070]' : 'text-slate-900'
                          }`}
                        >
                          {group.dayTitle}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums mt-0.5 truncate">
                          {group.receipts.length} biên lai
                          <span aria-hidden="true"> · </span>
                          <span className="text-sky-700 font-medium">
                            {group.totalDistanceKm.toFixed(1)} km
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            Trước KM: {formatVnd(group.totalBeforeDiscount)}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-sm font-bold text-[#007070]">
                          {formatVnd(group.totalReceived)}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {group.totalDiscount > 0 ? (
                            <span className="text-amber-700 font-medium">
                              KM -{formatVnd(group.totalDiscount)}
                            </span>
                          ) : (
                            <span>Không KM</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bộ lọc & Sắp xếp theo người đi (passenger mode) */}
          {groupMode === 'passenger' && passengerGroups.length > 0 && (
            <div className="rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] bg-white/85 dark:bg-[#1C1C1E]/85 backdrop-blur-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-white min-w-0">
                  <IconUsers className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4]" />
                  <span className="truncate">
                    {passengerGroups.length} nhóm người đi
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setPassengerSort((prev) =>
                      prev === 'recent' ? 'name' : 'recent'
                    )
                  }
                  className="min-h-[34px] px-2.5 rounded-[12px] border border-black/[0.08] dark:border-white/[0.12] bg-slate-50/90 dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <IconSort className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4]" />
                  <span>{passengerSort === 'recent' ? 'Gần nhất' : 'Tên A–Z'}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-0.5 px-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedPassengerKey(null)}
                  className={`min-h-[36px] px-3 rounded-[12px] text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                    activePassengerKey === null
                      ? 'bg-[#008080] border-[#008080] text-white'
                      : 'bg-white/90 dark:bg-white/[0.05] border-black/[0.08] dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.1]'
                  }`}
                >
                  Tất cả
                </button>
                {passengerGroups.map((group) => {
                  const isActive = activePassengerKey === group.passengerKey;
                  return (
                    <button
                      key={group.passengerKey}
                      type="button"
                      onClick={() =>
                        setSelectedPassengerKey((prev) =>
                          prev === group.passengerKey ? null : group.passengerKey
                        )
                      }
                      className={`min-h-[36px] max-w-[190px] px-3 rounded-[12px] text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors border ${
                        isActive
                          ? 'bg-[#008080] border-[#008080] text-white'
                          : 'bg-white/90 dark:bg-white/[0.05] border-black/[0.08] dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.1]'
                      }`}
                    >
                      <span className="truncate">{group.displayName}</span>
                      <span className="tabular-nums opacity-75">
                        {group.receipts.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {/* Bộ lọc & Sắp xếp theo công ty (company mode) */}
          {groupMode === 'company' && companyGroups.length > 0 && (
            <div className="rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] bg-white/85 dark:bg-[#1C1C1E]/85 backdrop-blur-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-white min-w-0">
                  <IconBrand className="w-3.5 h-3.5 text-[#5856D6] dark:text-[#A8A6FF]" />
                  <span className="truncate">
                    {companyGroups.length} nhóm công ty
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCompanySort((prev) =>
                      prev === 'recent' ? 'name' : 'recent'
                    )
                  }
                  className="min-h-[34px] px-2.5 rounded-[12px] border border-black/[0.08] dark:border-white/[0.12] bg-slate-50/90 dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <IconSort className="w-3.5 h-3.5 text-[#5856D6] dark:text-[#A8A6FF]" />
                  <span>{companySort === 'recent' ? 'Gần nhất' : 'Tên A–Z'}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-0.5 px-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedCompanyKey(null)}
                  className={`min-h-[36px] px-3 rounded-[12px] text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                    activeCompanyKey === null
                      ? 'bg-[#5856D6] border-[#5856D6] text-white'
                      : 'bg-white/90 dark:bg-white/[0.05] border-black/[0.08] dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.1]'
                  }`}
                >
                  Tất cả
                </button>
                {companyGroups.map((group) => {
                  const isActive = activeCompanyKey === group.companyKey;
                  return (
                    <button
                      key={group.companyKey}
                      type="button"
                      onClick={() =>
                        setSelectedCompanyKey((prev) =>
                          prev === group.companyKey ? null : group.companyKey
                        )
                      }
                      className={`min-h-[36px] max-w-[210px] px-3 rounded-[12px] text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors border ${
                        isActive
                          ? 'bg-[#5856D6] border-[#5856D6] text-white'
                          : 'bg-white/90 dark:bg-white/[0.05] border-black/[0.08] dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.1]'
                      }`}
                    >
                      <span className="truncate">{group.displayName}</span>
                      <span className="tabular-nums opacity-75">
                        {group.receipts.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {visibleGroups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <IconHistory className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <div className="text-sm font-medium text-slate-700">
            {history.length === 0
              ? 'Chưa có biên lai'
              : searched.length > 0
                ? 'Không có biên lai trong khoảng thời gian này'
                : 'Không tìm thấy'}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {history.length === 0
              ? 'Biên lai đã quét hoặc in sẽ tự lưu tại đây.'
              : searched.length > 0
                ? 'Thử chọn Tuần, Tháng hoặc Tất cả trên biểu đồ cột.'
                : 'Thử từ khóa khác để tìm kiếm biên lai.'}
          </p>
        </div>
      ) : groupMode === 'day' ? (
        <div className="space-y-3">
          {visibleGroups.map((group) => (
            <div
              key={group.dayKey}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  {group.dayTitle}
                </span>
                <div className="flex items-center gap-2 text-slate-600 tabular-nums">
                  <span>{group.receipts.length} chuyến</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-sky-700">
                    {group.totalDistanceKm.toFixed(1)} km
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#007070]">
                    Thực nhận {formatVnd(group.totalReceived)}
                  </span>
                  {group.totalDiscount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">
                        KM -{formatVnd(group.totalDiscount)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {group.receipts.map((item) => renderReceiptRow(item, false))}
              </div>
            </div>
          ))}
        </div>
      ) : groupMode === 'passenger' ? (
        <div className="space-y-3">
          {visiblePassengerGroups.map((group) => {
            const expanded = isPassengerExpanded(group.passengerKey);
            return (
              <div
                key={group.passengerKey}
                className="rounded-[22px] border border-black/[0.06] dark:border-white/[0.1] bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-xl shadow-[0_4px_20px_rgba(0,0,0,0.03)] overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => togglePassengerExpand(group.passengerKey)}
                  aria-expanded={expanded}
                  className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <span
                    aria-hidden="true"
                    className={`w-10 h-10 rounded-[13px] text-xs font-bold flex items-center justify-center shrink-0 border ${
                      group.isUnassigned
                        ? 'bg-slate-100 dark:bg-white/[0.08] text-slate-500 dark:text-slate-300 border-black/[0.06] dark:border-white/[0.1]'
                        : 'bg-[#008080]/10 dark:bg-[#14B8A6]/18 text-[#007070] dark:text-[#5EEAD4] border-[#008080]/15 dark:border-[#5EEAD4]/20'
                    }`}
                  >
                    {group.isUnassigned ? (
                      <IconUser className="w-4 h-4" />
                    ) : (
                      getPassengerInitials(group.displayName)
                    )}
                  </span>

                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                      {group.displayName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 truncate">
                      {group.receipts.length} hóa đơn
                      <span aria-hidden="true"> · </span>
                      <span className="text-sky-700 dark:text-sky-400 font-medium">
                        {group.totalDistanceKm.toFixed(1)} km
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>Gần nhất {group.latestDateLabel}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums pr-0.5">
                    <div className="text-sm font-bold text-[#007070] dark:text-[#5EEAD4]">
                      {formatVnd(group.totalReceived)}
                    </div>
                    {group.totalDiscount > 0 && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium mt-0.5">
                        KM -{formatVnd(group.totalDiscount)}
                      </div>
                    )}
                  </div>

                  <span
                    aria-hidden="true"
                    className={`w-7 h-7 rounded-full bg-black/[0.04] dark:bg-white/[0.08] flex items-center justify-center text-slate-500 dark:text-slate-300 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      expanded ? 'rotate-180 text-[#008080] dark:text-[#5EEAD4]' : ''
                    }`}
                  >
                    <IconChevronDown className="w-4 h-4" />
                  </span>
                </button>

                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    expanded
                      ? 'grid-rows-[1fr] opacity-100 visible'
                      : 'grid-rows-[0fr] opacity-0 invisible pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="border-t border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.05] dark:divide-white/[0.07]">
                      {group.receipts.map((item) => renderReceiptRow(item, true))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleCompanyGroups.map((group) => {
            const expanded = isCompanyExpanded(group.companyKey);
            return (
              <div
                key={group.companyKey}
                className="rounded-[22px] border border-black/[0.06] dark:border-white/[0.1] bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-xl shadow-[0_4px_20px_rgba(0,0,0,0.03)] overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => toggleCompanyExpand(group.companyKey)}
                  aria-expanded={expanded}
                  className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <span
                    aria-hidden="true"
                    className={`w-10 h-10 rounded-[13px] text-xs font-bold flex items-center justify-center shrink-0 border ${
                      group.isUnassigned
                        ? 'bg-slate-100 dark:bg-white/[0.08] text-slate-500 dark:text-slate-300 border-black/[0.06] dark:border-white/[0.1]'
                        : 'bg-[#5856D6]/10 dark:bg-[#5E5CE6]/18 text-[#5856D6] dark:text-[#A8A6FF] border-[#5856D6]/15 dark:border-[#A8A6FF]/20'
                    }`}
                  >
                    {group.isUnassigned ? (
                      <IconBrand className="w-4 h-4" />
                    ) : (
                      getCompanyInitials(group.displayName)
                    )}
                  </span>

                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                      {group.displayName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 truncate">
                      {group.receipts.length} hóa đơn
                      <span aria-hidden="true"> · </span>
                      <span className="text-sky-700 dark:text-sky-400 font-medium">
                        {group.totalDistanceKm.toFixed(1)} km
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>Gần nhất {group.latestDateLabel}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums pr-0.5">
                    <div className="text-sm font-bold text-[#007070] dark:text-[#5EEAD4]">
                      {formatVnd(group.totalReceived)}
                    </div>
                    {group.totalDiscount > 0 && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium mt-0.5">
                        KM -{formatVnd(group.totalDiscount)}
                      </div>
                    )}
                  </div>

                  <span
                    aria-hidden="true"
                    className={`w-7 h-7 rounded-full bg-black/[0.04] dark:bg-white/[0.08] flex items-center justify-center text-slate-500 dark:text-slate-300 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      expanded ? 'rotate-180 text-[#5856D6] dark:text-[#A8A6FF]' : ''
                    }`}
                  >
                    <IconChevronDown className="w-4 h-4" />
                  </span>
                </button>

                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    expanded
                      ? 'grid-rows-[1fr] opacity-100 visible'
                      : 'grid-rows-[0fr] opacity-0 invisible pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="border-t border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.05] dark:divide-white/[0.07]">
                      {group.receipts.map((item) => renderReceiptRow(item, true))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {onUpdateReceiptPassenger && (
        <PassengerPickerModal
          isOpen={Boolean(editingReceipt)}
          receipt={editingReceipt}
          recentPassengerNames={recentPassengerNames}
          onClose={() => setEditingReceipt(null)}
          onConfirm={(passengerName, passengerContactId) => {
            if (!editingReceipt) return;
            onUpdateReceiptPassenger(
              editingReceipt.id,
              passengerName,
              passengerContactId
            );
          }}
        />
      )}

      {onUpdateReceiptCompany && (
        <CompanyPickerModal
          isOpen={Boolean(editingCompanyReceipt)}
          receipt={editingCompanyReceipt}
          recentCompanyNames={recentCompanyNames}
          onClose={() => setEditingCompanyReceipt(null)}
          onConfirm={(companyName) => {
            if (!editingCompanyReceipt) return;
            onUpdateReceiptCompany(editingCompanyReceipt.id, companyName);
          }}
        />
      )}
    </div>
  );
};
